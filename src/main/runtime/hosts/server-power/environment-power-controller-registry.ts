import type { EnvironmentPowerController } from './environment-power-controller'
import type { RuntimeHostPower } from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import type { EnvironmentPowerOpening } from '../../../../shared/remote-runtime/environment-power/environment-power-contract'
import type { EnvironmentPowerStopInspection } from '../../../../shared/remote-runtime/environment-power/environment-power-stop-inspection'
import type { DesktopPowerActionTrigger } from '../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'

export type EnvironmentPowerSource = 'desktop' | 'cli' | 'phone'

export type EnvironmentPowerService = {
  controller(id: string): EnvironmentPowerController | undefined
  phone(
    id: string,
    listedPairing?: { createdAt: number; pairingRevision: number; pairingPublicKeyB64: string }
  ): { wake: boolean; stop: boolean } | undefined
  check(id: string, source: EnvironmentPowerSource): Promise<RuntimeHostPower | null>
  inspectStop(
    id: string,
    source: EnvironmentPowerSource | DesktopPowerActionTrigger
  ): Promise<EnvironmentPowerStopInspection>
  wake(
    id: string,
    intent: 'open' | 'start',
    source: EnvironmentPowerSource,
    waitMs?: number
  ): Promise<EnvironmentPowerOpening>
  stop(id: string, source: EnvironmentPowerSource, waitMs?: number): Promise<RuntimeHostPower>
}

let desktop: EnvironmentPowerService | undefined
let serverHoldEnabledCheck: (() => boolean) | undefined
const powerListeners = new Set<() => void>()

/** The owning process installs its live Experimental setting read here; absent means off. */
export function setServerHoldEnabledCheck(check: (() => boolean) | undefined): void {
  serverHoldEnabledCheck = check
}

export function isEnvironmentPowerEnabled(): boolean {
  return serverHoldEnabledCheck?.() === true
}

/** A binding can change without a transport snapshot, for instance when no status owner exists. */
export function notifyEnvironmentPowerChanged(): void {
  for (const listener of powerListeners) {
    listener()
  }
}

export function onEnvironmentPowerChanged(listener: () => void): () => void {
  powerListeners.add(listener)
  return () => powerListeners.delete(listener)
}

export function registerEnvironmentPowerService(
  service: EnvironmentPowerService | undefined
): void {
  if (desktop !== service) {
    desktop = service
    notifyEnvironmentPowerChanged()
  }
}

export function getEnvironmentPowerService(): EnvironmentPowerService | undefined {
  return desktop
}

export function getEnvironmentPowerController(id: string): EnvironmentPowerController | undefined {
  return isEnvironmentPowerEnabled() ? desktop?.controller(id) : undefined
}
