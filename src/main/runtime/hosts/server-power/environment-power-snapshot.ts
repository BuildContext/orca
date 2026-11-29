import type { EnvironmentPowerRecord } from '../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import type {
  RuntimeHostPower,
  RuntimeHostPowerPhase
} from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import type { PowerFailure } from './environment-power-shutdown'

export function initialPowerSnapshot(
  record: EnvironmentPowerRecord,
  consent: RuntimeHostPower['consent']
): RuntimeHostPower {
  const offAt = consent === 'granted' ? record.confirmedOffAt : undefined
  return {
    phase: offAt === undefined ? 'unknown' : 'off',
    observedAt: offAt ?? null,
    ...(record.idleShutdownMinutes && consent === 'granted' ? { idleShutdownAt: null } : {}),
    autoWakeOnOpen: record.autoWakeOnOpen,
    consent
  }
}

export function observedPowerSnapshot(
  previous: RuntimeHostPower,
  phase: RuntimeHostPowerPhase,
  at: number,
  failure?: PowerFailure
): RuntimeHostPower {
  return {
    phase,
    observedAt: at,
    consent: previous.consent,
    autoWakeOnOpen: previous.autoWakeOnOpen,
    ...(previous.idleShutdownAt === undefined
      ? {}
      : { idleShutdownAt: phase === 'on' && !failure ? previous.idleShutdownAt : null }),
    ...(failure ? { failure: { ...failure, at } } : {})
  }
}
