import type { EnvironmentPowerConfig } from '../host-store/runtime-environment-power-records'
import type { RuntimeHostPower } from '../host-status/runtime-host-power'
import type { EnvironmentPowerOpening } from './environment-power-contract'
import type { EnvironmentPowerStopInspection } from './environment-power-stop-inspection'

type PowerTarget = { environmentId: string }
export type DesktopPowerActionTrigger = 'settings' | 'sidebar'
type PowerActionTarget = PowerTarget & { trigger: DesktopPowerActionTrigger }

/** Echo this descriptor from the preview; do not look up a fresh pairing after consent. */
export type EnvironmentPowerConfigDescriptor = PowerTarget & {
  name: string
  hostKeyFingerprint: string
  createdAt: number
  expectedRevision: number | null
}

export type EnvironmentPowerAgentDraft =
  | { state: 'waiting' | 'invalid' }
  | { state: 'ready'; commands: EnvironmentPowerConfig['commands'] }

export type EnvironmentPowerConfigView = {
  descriptor: EnvironmentPowerConfigDescriptor
  config: EnvironmentPowerConfig | null
  consent: 'granted' | 'required' | null
  /** The requested draft with its exact executable paths, ready for display and consent. */
  resolvedConfig: EnvironmentPowerConfig | null
  onlyRevokes?: true
  localDetail?: string
}

export type RuntimeEnvironmentPowerApi = {
  beginAgentDraft: (args: { descriptor: EnvironmentPowerConfigDescriptor }) => Promise<string>
  readAgentDraft: (args: {
    descriptor: EnvironmentPowerConfigDescriptor
  }) => Promise<EnvironmentPowerAgentDraft | null>
  getPowerConfig: (
    args: PowerTarget & { config?: EnvironmentPowerConfig }
  ) => Promise<EnvironmentPowerConfigView>
  savePowerConfig: (args: {
    descriptor: EnvironmentPowerConfigDescriptor
    config: EnvironmentPowerConfig
    consent: boolean
  }) => Promise<RuntimeHostPower>
  removePowerConfig: (args: { descriptor: EnvironmentPowerConfigDescriptor }) => Promise<void>
  resetIdleShutdown: (args: PowerTarget) => Promise<void>
  checkPower: (args: PowerTarget) => Promise<{ power: RuntimeHostPower; localDetail?: string }>
  inspectPowerStop: (args: PowerActionTarget) => Promise<EnvironmentPowerStopInspection>
  powerOn: (
    args: PowerTarget & {
      trigger: DesktopPowerActionTrigger | 'workspace-open'
      expectedPairingRevision?: number
    }
  ) => Promise<EnvironmentPowerOpening>
  powerOff: (
    args: PowerActionTarget & { acknowledgeAllWorkspaces: true }
  ) => Promise<RuntimeHostPower>
  openPowered: (args: PowerTarget) => Promise<EnvironmentPowerOpening>
}
