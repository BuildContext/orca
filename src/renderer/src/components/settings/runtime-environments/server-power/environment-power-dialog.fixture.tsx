import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { Dialog } from '../../../ui/dialog'
import { EnvironmentPowerConsent, type EnvironmentPowerPreview } from './environment-power-consent'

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
