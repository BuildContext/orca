import { randomInt } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { listEphemeralVmRuntimes } from '../ephemeral-vm-store/ephemeral-vm-runtime-store'
import { classifyRuntimeEnvironmentHost } from '../host-catalog/runtime-environment-host-kind'
import {
  isEphemeralVmRuntimeEnvironment,
  preferredEndpoint
} from '../host-catalog/runtime-environments'
import { readEnvironmentStoreSelection } from './runtime-environment-store-file'
import {
  EnvironmentPowerConfigSchema,
  environmentPowerRecordFor,
  parseEnvironmentPowerFile,
  readEnvironmentPowerText,
  writeEnvironmentPowerRecord,
  type EnvironmentPowerConfig,
  type EnvironmentPowerRecord,
  type PowerFile
} from './runtime-environment-power-records'
import {
  readEnvironmentStoreRecords,
  RuntimeEnvironmentStoreError
} from './runtime-environment-store-records'
import type {
  EnvironmentPowerStoreCommand,
  EnvironmentPowerStoreSuccess
} from './runtime-environment-store-worker-protocol'

type Binding = Pick<EnvironmentPowerRecord, 'environmentId' | 'createdAt' | 'pairingPublicKeyB64'>
type Owners = Map<string, Pick<Binding, 'createdAt' | 'pairingPublicKeyB64'> | null>
type PowerTarget = Pick<Binding, 'environmentId' | 'createdAt'> & { pairingPublicKeyB64?: string }

export type PowerConfigSaveArgs = Binding & {
  expectedRevision: number | null
  config: EnvironmentPowerConfig
  consent: boolean
}
export type PowerConfirmedOffArgs = Binding & {
  expectedRevision: number
  confirmedOffAt: number | null
}
export type PowerRemoveArgs = Pick<Binding, 'environmentId' | 'createdAt'> & {
  expectedRevision?: number | null
}
export type EnvironmentPowerReadResult = {
  record: EnvironmentPowerRecord
  consent: 'granted' | 'required'
} | null

function readOwners(userDataPath: string, target: PowerTarget | null): Owners {
  const { environments, unreadable } = readEnvironmentStoreRecords(userDataPath)
  const owners: Owners = new Map()
  for (const { id } of unreadable) {
    if (id !== undefined) {
      owners.set(id, null)
    }
  }
  for (const env of environments) {
    owners.set(
      env.id,
      owners.has(env.id)
        ? null
        : {
            createdAt: env.createdAt,
            pairingPublicKeyB64: preferredEndpoint(env).publicKeyB64
          }
    )
  }
  if (!target) {
    return owners
  }
  const owner = owners.get(target.environmentId)
  if (
    owner &&
    owner.createdAt === target.createdAt &&
    (target.pairingPublicKeyB64 === undefined ||
      owner.pairingPublicKeyB64 === target.pairingPublicKeyB64)
  ) {
    const eligible = readEnvironmentStoreSelection(userDataPath, {}, ({ environments }) => {
      const env = environments.find(({ id }) => id === target.environmentId)
      return (
        !!env &&
        env.createdAt === owner.createdAt &&
        preferredEndpoint(env).publicKeyB64 === owner.pairingPublicKeyB64 &&
        !isEphemeralVmRuntimeEnvironment(env) &&
        !env.connectionDependency &&
        !env.pendingSshAccessOperation &&
        classifyRuntimeEnvironmentHost(env).kind === 'network'
      )
    })
    if (
      !eligible ||
      listEphemeralVmRuntimes(userDataPath).some(
        (vm) => vm.runtimeEnvironmentId === target.environmentId
      )
    ) {
      owners.set(target.environmentId, null)
    }
  }
  return owners
}

function isOrphan(owners: Owners, record: EnvironmentPowerRecord): boolean {
  const owner = owners.get(record.environmentId)
  // A duplicate or unreadable pairing still owns its power record; this build cannot prune it.
  return owner !== null && owner?.createdAt !== record.createdAt
}

function requireBinding(owners: Owners, binding: Binding): void {
  const owner = owners.get(binding.environmentId)
  if (
    !owner ||
    owner.createdAt !== binding.createdAt ||
    owner.pairingPublicKeyB64 !== binding.pairingPublicKeyB64
  ) {
    throw new RuntimeEnvironmentStoreError(
      'invalid_argument',
      'The paired server changed. Reload its power settings and retry.'
    )
  }
}

function requireRevision(current: EnvironmentPowerRecord | null, expected: number | null): void {
  if ((current?.revision ?? null) !== expected) {
    throw new RuntimeEnvironmentStoreError(
      'invalid_argument',
      'Environment power settings changed. Reload and retry.'
    )
  }
}

function savedConfig(
  args: PowerConfigSaveArgs,
  current: EnvironmentPowerRecord | null,
  revision: number,
  now: number
): EnvironmentPowerRecord {
  const config = EnvironmentPowerConfigSchema.safeParse(args.config)
  if (!config.success) {
    throw new RuntimeEnvironmentStoreError(
      'invalid_argument',
      'Invalid environment power configuration.'
    )
  }
  requireRevision(current, args.expectedRevision)
  const changedProvider =
    !current ||
    current.pairingPublicKeyB64 !== args.pairingPublicKeyB64 ||
    !isDeepStrictEqual(current.commands, config.data.commands) ||
    !isDeepStrictEqual(current.passEnv, config.data.passEnv)
  const consentRequired =
    changedProvider ||
    (config.data.autoWakeOnOpen && !current.autoWakeOnOpen) ||
    (config.data.phone.wake && !current.phone.wake) ||
    (config.data.phone.stop && !current.phone.stop)
  if (consentRequired && args.consent !== true) {
    throw new RuntimeEnvironmentStoreError(
      'invalid_argument',
      'Confirm the local commands and permissions before saving power settings.'
    )
  }
  return {
    ...config.data,
    environmentId: args.environmentId,
    createdAt: args.createdAt,
    pairingPublicKeyB64: args.pairingPublicKeyB64,
    revision,
    consentedAt: args.consent === true || !current ? now : current.consentedAt,
    ...(!changedProvider && current.confirmedOffAt !== undefined
      ? { confirmedOffAt: current.confirmedOffAt }
      : {})
  }
}

function confirmedOffRecord(
  current: EnvironmentPowerRecord | null,
  args: PowerConfirmedOffArgs
): EnvironmentPowerRecord {
  requireRevision(current, args.expectedRevision)
  if (
    !current ||
    current.createdAt !== args.createdAt ||
    current.pairingPublicKeyB64 !== args.pairingPublicKeyB64
  ) {
    throw new RuntimeEnvironmentStoreError(
      'invalid_argument',
      'Only a currently consented power configuration can confirm server power.'
    )
  }
  if ((current.confirmedOffAt ?? null) === args.confirmedOffAt) {
    return current
  }
  const { confirmedOffAt: _previous, ...config } = current
  return {
    ...config,
    revision: current.revision + 1,
    ...(args.confirmedOffAt !== null ? { confirmedOffAt: args.confirmedOffAt } : {})
  }
}

function recordAfterRemoval(
  stored: EnvironmentPowerRecord | null,
  args: PowerRemoveArgs,
  owners: Owners
): EnvironmentPowerRecord | null {
  const current = stored?.createdAt === args.createdAt ? stored : null
  if (args.expectedRevision !== undefined) {
    if (owners.get(args.environmentId)?.createdAt !== args.createdAt) {
      throw new RuntimeEnvironmentStoreError(
        'invalid_argument',
        'The paired server changed. Reload its power settings and retry.'
      )
    }
    requireRevision(current, args.expectedRevision)
  } else if (current && !isOrphan(owners, current)) {
    throw new RuntimeEnvironmentStoreError(
      'invalid_argument',
      'Removing an active power configuration requires its current revision.'
    )
  }
  return current || (stored && isOrphan(owners, stored)) ? null : stored
}

function hasReadableRecord(file: PowerFile): boolean {
  for (const record of file.byId.values()) {
    if (record) {
      return true
    }
  }
  return false
}

export function executeEnvironmentPowerCommand(
  command: EnvironmentPowerStoreCommand
): EnvironmentPowerStoreSuccess {
  const [userDataPath, subject] = command.args
  const environmentId = typeof subject === 'string' ? subject : subject.environmentId
  const file = parseEnvironmentPowerFile(userDataPath, readEnvironmentPowerText(userDataPath))
  const stored = environmentPowerRecordFor(file, environmentId)

  let target: PowerTarget | null
  if (command.operation === 'readEnvironmentPower') {
    if (!stored) {
      return { operation: command.operation, value: null }
    }
    // Key rotation still exposes the record for renewed consent; the creation must match.
    target = { environmentId, createdAt: stored.createdAt }
  } else if (command.operation === 'removeEnvironmentPower') {
    if (command.args[1].expectedRevision === undefined && !stored && !hasReadableRecord(file)) {
      return { operation: command.operation, value: undefined }
    }
    // Even a hidden pairing owns its record. Removal never needs the overlaid host view.
    target = null
  } else {
    target = command.args[1]
  }
  const owners = readOwners(userDataPath, target)
  let next: EnvironmentPowerRecord | null
  let result: EnvironmentPowerStoreSuccess
  switch (command.operation) {
    case 'readEnvironmentPower': {
      const owner = owners.get(environmentId)
      return {
        operation: command.operation,
        value:
          stored && owner && owner.createdAt === stored.createdAt
            ? {
                record: stored,
                consent:
                  owner.pairingPublicKeyB64 === stored.pairingPublicKeyB64 ? 'granted' : 'required'
              }
            : null
      }
    }
    case 'saveEnvironmentPowerConfig': {
      const args = command.args[1]
      requireBinding(owners, args)
      const current = stored?.createdAt === args.createdAt ? stored : null
      // Removal and recreation may happen within one millisecond; don't reuse the old revision.
      const revision = current ? current.revision + 1 : randomInt(1, 2 ** 48 - 1)
      next = savedConfig(args, current, revision, Date.now())
      result = { operation: command.operation, value: next }
      break
    }
    case 'setEnvironmentPowerConfirmedOff':
      requireBinding(owners, command.args[1])
      next = confirmedOffRecord(stored, command.args[1])
      result = { operation: command.operation, value: next }
      break
    case 'removeEnvironmentPower':
      next = recordAfterRemoval(stored, command.args[1], owners)
      result = { operation: command.operation, value: undefined }
      break
  }
  writeEnvironmentPowerRecord(userDataPath, file, environmentId, next, (record) =>
    isOrphan(owners, record)
  )
  return result
}
