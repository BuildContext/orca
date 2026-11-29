import { isRuntimeHostPowerHeld, type RuntimeHostPower } from '../host-status/runtime-host-power'
import { RemoteRuntimeClientError } from '../remote-runtime-client-error'
import {
  RUNTIME_ENVIRONMENT_ASLEEP_ERROR_CODE,
  RUNTIME_ENVIRONMENT_WAKE_FAILED_ERROR_CODE,
  RUNTIME_ENVIRONMENT_WAKING_ERROR_CODE
} from '../recipe-vm-wake'

export const HOST_ENVIRONMENT_POWER_CAPABILITY = 'host.environment-power.v1'
export const ENVIRONMENT_POWER_WAKE_METHOD = 'runtimeEnvironment.power.wake'
export const ENVIRONMENT_POWER_STOP_METHOD = 'runtimeEnvironment.power.stop'
export const ENVIRONMENT_POWER_STATUS_METHOD = 'runtimeEnvironment.power.status'

export type EnvironmentPowerOpening = 'up' | 'slept' | 'waking' | 'wake-failed'
export type EnvironmentPowerStopReceipt = { phase: 'stopping' | 'off' }

export const ENVIRONMENT_POWER_ACTION_TIMEOUT_MS = 10 * 60_000
export const ENVIRONMENT_POWER_STOP_CONFIRM_MS = 3 * 60_000
export const MIN_IDLE_SHUTDOWN_MINUTES = 5
export const MAX_IDLE_SHUTDOWN_MINUTES = 1440

/** Deliberately provider-independent: these errors also reach the CLI and paired phones. */
export function runtimeHostPowerRefusal(power: RuntimeHostPower): RemoteRuntimeClientError | null {
  if (power.consent !== 'granted' || !isRuntimeHostPowerHeld(power.phase)) {
    return null
  }
  if (power.phase === 'stopping') {
    return new RemoteRuntimeClientError(
      RUNTIME_ENVIRONMENT_ASLEEP_ERROR_CODE,
      'This server is shutting down. Wait for it to turn off before starting it again.'
    )
  }
  if (power.phase === 'off') {
    return power.failure?.stage === 'start' || power.failure?.stage === 'readiness'
      ? new RemoteRuntimeClientError(
          RUNTIME_ENVIRONMENT_WAKE_FAILED_ERROR_CODE,
          'This server did not start. Check its power status before trying again.'
        )
      : new RemoteRuntimeClientError(
          RUNTIME_ENVIRONMENT_ASLEEP_ERROR_CODE,
          'This server is powered off. Start the server to connect.'
        )
  }
  return new RemoteRuntimeClientError(
    RUNTIME_ENVIRONMENT_WAKING_ERROR_CODE,
    'This server is starting. Wait for the Orca server to become ready.'
  )
}
