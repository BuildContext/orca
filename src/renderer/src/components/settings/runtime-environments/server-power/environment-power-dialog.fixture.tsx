import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { Dialog } from '../../../ui/dialog'
import { EnvironmentPowerConsent, type EnvironmentPowerPreview } from './environment-power-consent'
import type { EnvironmentPowerConfig } from '../../../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import type { RuntimeEnvironmentPowerApi } from '../../../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import { EnvironmentPowerDialog } from './environment-power-dialog'
import { azureVmCommands } from './azure-vm-power-preset'

const preview: EnvironmentPowerPreview = {
  descriptor: {
    environmentId: 'build-host',
    name: 'Build server',
    hostKeyFingerprint: 'SHA256:fLd7SGQIvAa0L0A0B35p3MZmN8pI4jI3zt7PZ8OG6iw',
    createdAt: 1700000000000,
    expectedRevision: null
  },
  config: {
    commands: {
      status: { program: '/opt/build-tools/power', args: ['status', 'Build server'] },
      start: { program: '/opt/build-tools/power', args: ['start', 'Build server'] },
      stop: { program: '/opt/build-tools/power', args: ['stop', 'Build server'] }
    },
    passEnv: ['CLOUD_PROFILE'],
    autoWakeOnOpen: false,
    phone: { wake: false, stop: false }
  }
}

export const securityReview = defineFixture({
  width: 600,
  render: () => (
    <Dialog open>
      <EnvironmentPowerConsent
        preview={preview}
        busy={false}
        onBack={() => {}}
        onConfirm={() => {}}
      />
    </Dialog>
  )
})

function settings(config: EnvironmentPowerConfig | null, agent = false) {
  const info = {
    descriptor: preview.descriptor,
    config,
    consent: config ? ('granted' as const) : null,
    resolvedConfig: null
  }
  const unavailable = async (): Promise<never> => {
    throw new Error('Not connected in a settings fixture')
  }
  const api: RuntimeEnvironmentPowerApi = {
    getPowerConfig: async () => info,
    readAgentDraft: async () =>
      agent ? { state: 'ready', commands: preview.config.commands } : null,
    beginAgentDraft: unavailable,
    savePowerConfig: unavailable,
    removePowerConfig: unavailable,
    checkPower: unavailable,
    resetIdleShutdown: unavailable,
    inspectPowerStop: unavailable,
    powerOn: unavailable,
    powerOff: unavailable,
    openPowered: unavailable
  }
  return defineFixture({
    width: 640,
    render: () => (
      <EnvironmentPowerDialog
        api={api}
        environmentId={info.descriptor.environmentId}
        name={info.descriptor.name}
        onClose={() => {}}
      />
    )
  })
}

export const azure = settings({
  ...preview.config,
  commands: azureVmCommands({
    subscription: 'Engineering',
    group: 'build-machines',
    name: 'build-01'
  })
})
export const custom = settings(preview.config)
export const agentDraft = settings(null, true)
