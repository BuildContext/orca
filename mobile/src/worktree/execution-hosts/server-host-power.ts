import type { MobileRelayHost } from '../../../../src/shared/remote-runtime/relay/mobile-relay-hosts-contract'
import type { Translate } from '../../i18n/mobile-i18n'

export type ServerHostPower = NonNullable<MobileRelayHost['power']>

export function canStartServer(power: ServerHostPower): boolean {
  return power.canWake === true && (power.phase === 'off' || power.phase === 'unknown')
}

export function canStopServer(power: ServerHostPower): boolean {
  return power.canStop === true && power.phase !== 'off' && power.phase !== 'stopping'
}

function phaseLabel(phase: ServerHostPower['phase'], t: Translate): string {
  switch (phase) {
    case 'unknown':
      return t('environmentPower.phase.unknown', 'Power state unknown')
    case 'off':
      return t('environmentPower.phase.off', 'Powered off')
    case 'on':
      return t('environmentPower.phase.on', 'Powered on')
    case 'starting':
      return t('environmentPower.phase.starting', 'Starting server…')
    case 'waiting-for-server':
      return t('environmentPower.phase.waiting', 'Waiting for Orca server…')
    case 'stopping':
      return t('environmentPower.phase.stopping', 'Shutting down…')
  }
}

function failureLabel(failed: ServerHostPower['failed'], t: Translate): string | null {
  switch (failed) {
    case 'status':
      return t('environmentPower.failed.status', 'Power check failed')
    case 'start':
      return t('environmentPower.failed.start', 'Start failed')
    case 'readiness':
      return t('environmentPower.failed.readiness', 'Server not reachable')
    case 'stop':
      return t('environmentPower.failed.stop', 'Shutdown failed')
    case undefined:
      return null
  }
}

export function serverPowerLabel(power: ServerHostPower, t: Translate): string {
  const phase = phaseLabel(power.phase, t)
  const failure = failureLabel(power.failed, t)
  return failure ? `${phase} · ${failure}` : phase
}
