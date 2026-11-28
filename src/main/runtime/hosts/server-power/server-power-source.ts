import type { EnvironmentStatus } from '../../../environment-providers/environment-provider-driver'

export type ServerPowerStatus =
  | Extract<EnvironmentStatus, 'running' | 'suspended' | 'resuming' | 'suspending'>
  | 'unknown'

export type ServerPowerOperation = 'status' | 'start' | 'stop'
export type ServerPowerFailure = 'not-found' | 'exit' | 'timeout' | 'output'
export type ServerPowerResult<Op extends ServerPowerOperation> =
  | { ok: true; status: Op extends 'status' ? ServerPowerStatus : null }
  | { ok: false; reason: ServerPowerFailure }

export type ServerPowerSource = {
  run: (
    operation: ServerPowerOperation,
    signal: AbortSignal
  ) => Promise<ServerPowerResult<ServerPowerOperation>>
}
