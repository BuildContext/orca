import type { EnvironmentPowerController } from './environment-power-controller'
import type { RuntimeHostPower } from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import type { EnvironmentPowerOpening } from '../../../../shared/remote-runtime/environment-power/environment-power-contract'

export type EnvironmentPowerSource = 'desktop' | 'cli' | 'phone'

export type EnvironmentPowerService = {
  controller(id: string): EnvironmentPowerController | undefined
  phone(id: string): { wake: boolean; stop: boolean } | undefined
  check(id: string): Promise<RuntimeHostPower | null>
  wake(
    id: string,
    intent: 'open' | 'start',
    source: EnvironmentPowerSource,
    waitMs?: number
  ): Promise<EnvironmentPowerOpening>
  stop(id: string, source?: EnvironmentPowerSource): Promise<RuntimeHostPower>
}

let desktop: EnvironmentPowerService | undefined

export function registerEnvironmentPowerService(
  service: EnvironmentPowerService | undefined
): void {
  desktop = service
}

export function getEnvironmentPowerService(): EnvironmentPowerService | undefined {
  return desktop
}

export function getEnvironmentPowerController(id: string): EnvironmentPowerController | undefined {
  return desktop?.controller(id)
}
