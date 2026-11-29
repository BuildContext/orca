import { isDeepStrictEqual } from 'node:util'
import type { EnvironmentPowerConfig } from '../host-store/runtime-environment-power-records'

export function environmentPowerConsentChange(
  trusted: EnvironmentPowerConfig | null,
  next: EnvironmentPowerConfig
): 'provider' | 'grant' | 'revoke' | 'unchanged' {
  if (
    !trusted ||
    !isDeepStrictEqual(trusted.commands, next.commands) ||
    !isDeepStrictEqual(trusted.passEnv, next.passEnv)
  ) {
    return 'provider'
  }
  if (
    (next.idleShutdownMinutes !== undefined &&
      next.idleShutdownMinutes !== trusted.idleShutdownMinutes) ||
    (next.autoWakeOnOpen && !trusted.autoWakeOnOpen) ||
    (next.phone.wake && !trusted.phone.wake) ||
    (next.phone.stop && !trusted.phone.stop)
  ) {
    return 'grant'
  }
  return trusted.autoWakeOnOpen !== next.autoWakeOnOpen ||
    trusted.idleShutdownMinutes !== next.idleShutdownMinutes ||
    trusted.phone.wake !== next.phone.wake ||
    trusted.phone.stop !== next.phone.stop
    ? 'revoke'
    : 'unchanged'
}
