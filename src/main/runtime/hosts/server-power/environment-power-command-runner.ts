import path from 'node:path'
import { runProcess } from '@orca/process-host'
import { ENVIRONMENT_POWER_ACTION_TIMEOUT_MS } from '../../../../shared/remote-runtime/environment-power/environment-power-contract'
import { buildRecipeInheritedEnv } from '../../../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipe-env'
import type { PowerCommand } from '../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import { resolveCommandOnLocalPath } from '../../../ipc/command-path/command-path-resolver'
import {
  hydrateShellPath,
  mergePathSegments
} from '../../../startup/shell-environment/hydrate-shell-path'
import { parseEnvironmentPowerStatusOutput } from './environment-power-status-output'
import type {
  ServerPowerOperation,
  ServerPowerResult,
  ServerPowerTrigger
} from './server-power-source'

const MAX_OUTPUT_BYTES = 64 * 1024
const MAX_STDERR_TAIL_BYTES = 2 * 1024
const NETWORK_ENV = [
  'HTTP_PROXY',
  'http_proxy',
  'HTTPS_PROXY',
  'https_proxy',
  'ALL_PROXY',
  'all_proxy',
  'NO_PROXY',
  'no_proxy',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
  'NODE_EXTRA_CA_CERTS',
  'GIT_SSL_CAINFO',
  'CURL_CA_BUNDLE',
  'REQUESTS_CA_BUNDLE'
]

export type EnvironmentPowerCommandResult<Op extends ServerPowerOperation> =
  ServerPowerResult<Op> & { localStderrTail?: string }

function fullyQualifiedProgram(program: string | null): string | null {
  // A Windows root without a drive or a UNC share still depends on the current drive.
  return program && process.platform === 'win32' && path.parse(program).root.length <= 1
    ? null
    : program
}

export async function resolveEnvironmentPowerProgram(program: string): Promise<string | null> {
  if (!program || program.includes('\0')) {
    return null
  }
  if (path.isAbsolute(program)) {
    return fullyQualifiedProgram(program)
  }
  if (program === '.' || program === '..' || /[/\\:]/.test(program)) {
    return null
  }
  const hydration = await hydrateShellPath()
  if (hydration.ok) {
    mergePathSegments(hydration.segments)
  }
  // Short names are PATH lookups, not implicit executions from the Windows working directory.
  return fullyQualifiedProgram(await resolveCommandOnLocalPath(program, { cwd: '' }))
}

function localStderrTail(stderr: string): string {
  const bytes = Buffer.from(stderr)
  let start = Math.max(0, bytes.length - MAX_STDERR_TAIL_BYTES)
  while ((bytes[start] & 0xc0) === 0x80) {
    start++
  }
  return bytes.toString('utf8', start)
}

export function runEnvironmentPowerCommand<Op extends ServerPowerOperation>(
  operation: Op,
  command: PowerCommand,
  passEnv: readonly string[],
  options: { trigger: ServerPowerTrigger; includeLocalStderr?: boolean }
): Promise<EnvironmentPowerCommandResult<Op>>
export async function runEnvironmentPowerCommand(
  operation: ServerPowerOperation,
  command: PowerCommand,
  passEnv: readonly string[],
  options: { trigger: ServerPowerTrigger; includeLocalStderr?: boolean }
): Promise<EnvironmentPowerCommandResult<ServerPowerOperation>> {
  try {
    const program = await resolveEnvironmentPowerProgram(command.program)
    if (!program) {
      return { ok: false, reason: 'not-found' }
    }
    const startedAt = performance.now()
    const result = await runProcess(
      {
        program,
        args: command.args,
        env: buildRecipeInheritedEnv(process.env, [...NETWORK_ENV, ...passEnv]),
        timeoutMs: operation === 'status' ? 30_000 : ENVIRONMENT_POWER_ACTION_TIMEOUT_MS,
        maxOutputBytes: MAX_OUTPUT_BYTES,
        killOnOutputLimit: true,
        terminationBarrier: true
      },
      'tail'
    )
    console.info('[environment-power] command completed', {
      verb: operation,
      trigger: options.trigger,
      program: path.basename(program),
      code: result.code,
      durationMs: Math.round(performance.now() - startedAt)
    })
    const diagnostics =
      options.includeLocalStderr && result.stderr
        ? { localStderrTail: localStderrTail(result.stderr) }
        : {}
    if (result.timedOut) {
      return { ok: false, reason: 'timeout', ...diagnostics }
    }
    if (
      result.outputTruncated ||
      Buffer.byteLength(result.stdout) + Buffer.byteLength(result.stderr) > MAX_OUTPUT_BYTES
    ) {
      return { ok: false, reason: 'output', ...diagnostics }
    }
    if (result.code !== 0) {
      return { ok: false, reason: 'exit', ...diagnostics }
    }
    if (operation === 'status') {
      const status = parseEnvironmentPowerStatusOutput(result.stdout)
      return status === null
        ? { ok: false, reason: 'output', ...diagnostics }
        : { ok: true, status, ...diagnostics }
    }
    return { ok: true, status: null, ...diagnostics }
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
    return { ok: false, reason: code === 'ENOENT' || code === 'ENOTDIR' ? 'not-found' : 'exit' }
  }
}
