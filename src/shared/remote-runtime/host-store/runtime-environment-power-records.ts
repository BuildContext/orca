import { join } from 'node:path'
import { findNodeAtLocation, getNodeValue, parseTree, type ParseError } from 'jsonc-parser'
import { lockSync } from 'proper-lockfile'
import { z } from 'zod'
import { readNodeFileSyncWithinLimit } from '../../file-content/node-bounded-file-reader'
import { stringifyJsonWithinByteLimit } from '../../json-stream/node-bounded-json-stringify'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { writeSecureFile } from '../../secure-storage/secure-file'
import { readPrivateWindowsFile } from '../../secure-storage/secure-path-windows-acl'
import { parseRecipePassEnv } from '../ephemeral-vm-recipes/ephemeral-vm-recipe-env'
import { RuntimeEnvironmentStoreError } from './runtime-environment-store-records'
import { noteEnvironmentStoreWrite } from './runtime-environment-store-write-generation'
import {
  MAX_IDLE_SHUTDOWN_MINUTES,
  MIN_IDLE_SHUTDOWN_MINUTES
} from '../environment-power/environment-power-contract'

const MAX_FILE_BYTES = 1024 * 1024
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

const PowerCommandSchema = lazyZodSchema(() =>
  z.strictObject({
    program: z
      .string()
      .min(1)
      .max(4096)
      .refine((s) => !!s.trim() && !s.includes('\0')),
    args: z
      .array(
        z
          .string()
          .max(16_384)
          .refine((s) => !s.includes('\0'))
      )
      .max(256)
  })
)
export type PowerCommand = z.infer<typeof PowerCommandSchema>

export const EnvironmentPowerConfigSchema = lazyZodSchema(() =>
  z.strictObject({
    commands: z.strictObject({
      start: PowerCommandSchema,
      stop: PowerCommandSchema,
      status: PowerCommandSchema
    }),
    passEnv: z
      .array(z.string().max(256))
      .max(128)
      .refine((names) => {
        const parsed = parseRecipePassEnv(names)
        return (
          parsed !== null &&
          parsed.length === names.length &&
          parsed.every((name, i) => name === names[i])
        )
      }),
    autoWakeOnOpen: z.boolean(),
    idleShutdownMinutes: z
      .number()
      .int()
      .min(MIN_IDLE_SHUTDOWN_MINUTES)
      .max(MAX_IDLE_SHUTDOWN_MINUTES)
      .optional(),
    phone: z.strictObject({ wake: z.boolean(), stop: z.boolean() })
  })
)
export type EnvironmentPowerConfig = z.infer<typeof EnvironmentPowerConfigSchema>

export const EnvironmentPowerRecordSchema = lazyZodSchema(() =>
  EnvironmentPowerConfigSchema.extend({
    environmentId: z.string().min(1),
    createdAt: z.number().finite(),
    pairingPublicKeyB64: z.string().min(1),
    revision: z.number().int().nonnegative(),
    consentedAt: z.number().finite(),
    confirmedOffAt: z.number().finite().optional()
  })
)
export type EnvironmentPowerRecord = z.infer<typeof EnvironmentPowerRecordSchema>

type Entry = { id: string | undefined; raw: string }
export type PowerFile = {
  text: string | null
  entries: Entry[]
  byId: Map<string, EnvironmentPowerRecord | null>
}

export function getEnvironmentPowerStorePath(userDataPath: string): string {
  return join(userDataPath, 'orca-environment-power.json')
}

function invalid(path: string): RuntimeEnvironmentStoreError {
  return new RuntimeEnvironmentStoreError(
    'runtime_error',
    `Could not read Orca environment power settings at ${path}.`
  )
}

export function readEnvironmentPowerText(userDataPath: string): string | null {
  const path = getEnvironmentPowerStorePath(userDataPath)
  try {
    if (process.platform === 'win32') {
      const bytes = readPrivateWindowsFile(path, MAX_FILE_BYTES)
      return bytes === null ? null : utf8.decode(bytes)
    }
    const { buffer, stats } = readNodeFileSyncWithinLimit(path, MAX_FILE_BYTES, {
      regularFileOnly: true
    })
    if ((stats.mode & 0o022) !== 0 || (process.getuid && stats.uid !== process.getuid())) {
      throw invalid(path)
    }
    return utf8.decode(buffer)
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null
    }
    throw invalid(path)
  }
}

export function parseEnvironmentPowerFile(userDataPath: string, text: string | null): PowerFile {
  const file: PowerFile = { text, entries: [], byId: new Map() }
  if (text === null) {
    return file
  }
  try {
    const errors: ParseError[] = []
    const root = parseTree(text, errors, { disallowComments: true, allowTrailingComma: false })
    const servers = root && findNodeAtLocation(root, ['servers'])
    if (
      errors.length ||
      root?.type !== 'object' ||
      root.children?.length !== 2 ||
      findNodeAtLocation(root, ['version'])?.value !== 1 ||
      servers?.type !== 'array'
    ) {
      throw new Error('Invalid environment power file structure.')
    }
    let start = servers.offset + 1
    const nodes = servers.children ?? []
    for (const [i, node] of nodes.entries()) {
      const idFields =
        node.type === 'object'
          ? (node.children?.filter(
              (property) => property.children?.[0]?.value === 'environmentId'
            ) ?? [])
          : []
      let environmentId: string | undefined
      for (const field of idFields) {
        const id: unknown = field.children?.[1]?.value
        if (typeof id !== 'string' || !id) {
          continue
        }
        environmentId = id
        const parsed =
          idFields.length === 1 && !file.byId.has(id)
            ? EnvironmentPowerRecordSchema.safeParse(getNodeValue(node))
            : null
        file.byId.set(id, parsed?.success ? parsed.data : null)
      }
      // Keep both the lexeme and its surrounding whitespace, not a re-serialization of foreign JSON.
      const end =
        i + 1 === nodes.length
          ? servers.offset + servers.length - 1
          : text.indexOf(',', node.offset + node.length)
      file.entries.push({ id: environmentId, raw: text.slice(start, end) })
      start = end + 1
    }
  } catch {
    throw invalid(getEnvironmentPowerStorePath(userDataPath))
  }
  return file
}

export function environmentPowerRecordFor(
  file: PowerFile,
  environmentId: string
): EnvironmentPowerRecord | null {
  const record = file.byId.get(environmentId)
  if (record === null) {
    throw new RuntimeEnvironmentStoreError(
      'runtime_error',
      'This server has unreadable or duplicate power settings; they were not changed.'
    )
  }
  return record ?? null
}

export function writeEnvironmentPowerRecord(
  userDataPath: string,
  file: PowerFile,
  environmentId: string,
  next: EnvironmentPowerRecord | null,
  isOrphan: (record: EnvironmentPowerRecord) => boolean
): void {
  const previous = environmentPowerRecordFor(file, environmentId)
  const serialized =
    next === null || next === previous
      ? null
      : stringifyJsonWithinByteLimit(EnvironmentPowerRecordSchema.parse(next), MAX_FILE_BYTES)
          .serialized
  const entries: string[] = []
  for (const entry of file.entries) {
    if (entry.id === environmentId && next !== previous) {
      if (serialized !== null) {
        entries.push(serialized)
      }
      continue
    }
    const record = entry.id === undefined ? null : file.byId.get(entry.id)
    if (!record || entry.id === environmentId || !isOrphan(record)) {
      entries.push(entry.raw)
    }
  }
  if (previous === null && serialized !== null) {
    entries.push(serialized)
  }
  if (previous === next && entries.length === file.entries.length) {
    return
  }
  const contents = `{"version":1,"servers":[${entries.join(',')}]}`
  if (Buffer.byteLength(contents) > MAX_FILE_BYTES) {
    throw new RuntimeEnvironmentStoreError(
      'runtime_error',
      'Environment power settings exceed the store capacity.'
    )
  }
  // CLI removal and desktop mutations share this file. Serialize publication and compare the entire snapshot.
  const path = getEnvironmentPowerStorePath(userDataPath)
  const release = lockSync(path, { realpath: false })
  try {
    if (readEnvironmentPowerText(userDataPath) !== file.text) {
      throw new RuntimeEnvironmentStoreError(
        'invalid_argument',
        'Environment power settings changed. Reload and retry.'
      )
    }
    if (
      !writeSecureFile(path, contents, {
        durable: true,
        ownerOnly: true,
        onPublished: noteEnvironmentStoreWrite
      })
    ) {
      throw new RuntimeEnvironmentStoreError(
        'runtime_error',
        'Could not save environment power settings with owner-only permissions.'
      )
    }
  } finally {
    release()
  }
}
