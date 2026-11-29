import { defineFixture } from '@/component-fixtures/component-fixture'
import type { EnvironmentPowerStopInspection } from '../../../../../../shared/remote-runtime/environment-power/environment-power-stop-inspection'
import { ServerStopConfirmation } from './server-stop-confirmation'

function inspection(value?: EnvironmentPowerStopInspection, starting = false) {
  return defineFixture({
    width: 480,
    render: () => (
      <ServerStopConfirmation
        name="Build server"
        starting={starting}
        inspection={value}
        onStop={() => {}}
        onCancel={() => {}}
      />
    )
  })
}
export const checking = inspection()
export const deferred = inspection(
  { starting: true, agents: [], bots: [], openTerminals: null, verified: false },
  true
)
export const active = inspection({
  starting: false,
  agents: ['Compiler: Build worker'],
  bots: ['Nightly review'],
  openTerminals: 2,
  verified: true
})
export const idle = inspection({
  starting: false,
  agents: [],
  bots: [],
  openTerminals: 1,
  verified: true
})
