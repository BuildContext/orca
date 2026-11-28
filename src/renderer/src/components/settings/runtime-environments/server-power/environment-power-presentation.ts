import type { Translate } from '@/i18n/use-translate'
import type { RuntimeHostPower } from '../../../../../../shared/remote-runtime/host-status/runtime-host-power'

import type { EphemeralVmHostLifecycle } from '../../../../../../shared/execution-host/execution-host-health'
import type { RuntimeStatusByEnvironmentId } from '../../../../../../shared/execution-host/execution-host-registry-entry'

export function sidebarVmLifecycles(
  recipes: readonly EphemeralVmHostLifecycle[] | undefined,
  statuses: RuntimeStatusByEnvironmentId | undefined
): readonly EphemeralVmHostLifecycle[] | undefined {
  let rows: EphemeralVmHostLifecycle[] | undefined
  for (const [runtimeEnvironmentId, entry] of statuses ?? []) {
    const power = entry.snapshot?.power
    if (power?.consent !== 'granted') {
      continue
    }
    let powerState: 'suspended' | 'waking' | 'suspending'
    switch (power.phase) {
      case 'off':
        powerState = 'suspended'
        break
      case 'starting':
      case 'waiting-for-server':
        powerState = 'waking'
        break
      case 'stopping':
        powerState = 'suspending'
        break
      case 'on':
      case 'unknown':
        continue
    }
    rows ??= [...(recipes ?? [])]
    rows.push({ runtimeEnvironmentId, powerState })
  }
  return rows ?? recipes
}

export function canStartEnvironmentPower(power?: RuntimeHostPower): boolean {
  return power?.consent === 'granted' && (power.phase === 'off' || power.phase === 'unknown')
}

export function canStopEnvironmentPower(power?: RuntimeHostPower): boolean {
  return power?.consent === 'granted' && power.phase !== 'off' && power.phase !== 'stopping'
}

export function environmentPowerLabel(power: RuntimeHostPower, t: Translate): string {
  if (power.consent === 'required') {
    return t('environmentPower.consentRequired', 'Power commands need approval')
  }
  switch (power.phase) {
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

export function environmentPowerFailureLabel(power: RuntimeHostPower, t: Translate): string | null {
  const failure = power.failure
  if (!failure) {
    return null
  }
  switch (failure.reason) {
    case 'not-found':
      return t(
        'environmentPower.failure.notFound',
        'The configured program was not found on this computer.'
      )
    case 'exit':
      return t(
        'environmentPower.failure.exit',
        'The local power command failed. Check its diagnostics in Power settings.'
      )
    case 'timeout':
      return t(
        'environmentPower.failure.timeout',
        'The power operation timed out. Check the server’s power state.'
      )
    case 'output':
      return t(
        'environmentPower.failure.output',
        'The power command returned invalid or excessive output.'
      )
    case 'still-off':
      return t('environmentPower.failure.stillOff', 'The provider still reports the server is off.')
    case 'unreachable':
      return t(
        'environmentPower.failure.unreachable',
        'The server could not be confirmed ready. Check the network connection.'
      )
    case 'contradicted':
      return t(
        'environmentPower.failure.contradicted',
        'Orca heard from the server while the provider reported it was off. Check which server the commands target.'
      )
  }
}
