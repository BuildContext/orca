export type RuntimeHostPowerPhase =
  | 'unknown'
  | 'on'
  | 'off'
  | 'starting'
  | 'waiting-for-server'
  | 'stopping'

export type RuntimeHostPowerFailure = {
  stage: 'status' | 'start' | 'readiness' | 'stop'
  reason: 'not-found' | 'exit' | 'timeout' | 'output' | 'still-off' | 'unreachable' | 'contradicted'
  at: number
}

export type RuntimeHostPower = {
  phase: RuntimeHostPowerPhase
  observedAt: number | null
  autoWakeOnOpen: boolean
  /** A desktop-local estimate; absent unless auto-shutdown is armed. Never persisted. */
  idleShutdownAt?: number | null
  consent: 'granted' | 'required'
  failure?: RuntimeHostPowerFailure
}

export function isRuntimeHostPowerHeld(phase: RuntimeHostPowerPhase): boolean {
  return (
    phase === 'off' ||
    phase === 'starting' ||
    phase === 'waiting-for-server' ||
    phase === 'stopping'
  )
}
