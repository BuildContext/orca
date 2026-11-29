import type { DesktopPowerActionTrigger } from '../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import type { EnvironmentPowerSource } from './environment-power-controller-registry'
import type { EnvironmentStatus } from '../../../environment-providers/environment-provider-driver'

export type ServerPowerStatus =
  | Extract<EnvironmentStatus, 'running' | 'suspended' | 'resuming' | 'suspending'>
  | 'unknown'

export type ServerPowerOperation = 'status' | 'start' | 'stop'
export type ServerPowerTrigger =
  | EnvironmentPowerSource
  | DesktopPowerActionTrigger
  | 'workspace-open'
  | 'auto-shutdown'
  | 'polling'
export type ServerPowerRequest = { signal: AbortSignal; trigger: ServerPowerTrigger }
export type ServerPowerFailure = 'not-found' | 'exit' | 'timeout' | 'output'
export type ServerPowerResult<Op extends ServerPowerOperation> =
  | { ok: true; status: Op extends 'status' ? ServerPowerStatus : null }
  | { ok: false; reason: ServerPowerFailure }

export type ServerPowerSource = {
  run: (
    operation: ServerPowerOperation,
    request: ServerPowerRequest
  ) => Promise<ServerPowerResult<ServerPowerOperation>>
}
