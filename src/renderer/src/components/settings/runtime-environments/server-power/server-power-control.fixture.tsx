import { defineFixture } from '../../../../component-fixtures/component-fixture'
import type { RuntimeHostPower } from '../../../../../../shared/remote-runtime/host-status/runtime-host-power'
import { useTranslate } from '@/i18n/use-translate'
import { ServerListRow } from '../../host-rows/ServerListRow'
import { ServerPowerControl } from './server-power-control'
import { environmentPowerLabel } from './environment-power-presentation'

function Row({ phase }: { phase: RuntimeHostPower['phase'] }) {
  const t = useTranslate()
  const power: RuntimeHostPower = {
    phase,
    consent: 'granted',
    observedAt: 1,
    autoWakeOnOpen: false
  }
  const connected = phase === 'on'
  return (
    <ServerListRow
      name="Build server"
      meta="build.example.test"
      status={{ label: environmentPowerLabel(power, t), tone: connected ? 'success' : 'muted' }}
      primaryAction={
        <ServerPowerControl
          power={power}
          name="Build server"
          connected={connected}
          busy={false}
          checking={false}
          onStart={() => {}}
          onStop={() => {}}
          onConnect={() => {}}
          onDisconnect={() => {}}
        />
      }
    />
  )
}

export const off = defineFixture({ width: 540, render: () => <Row phase="off" /> })
export const connectedMenu = defineFixture({
  width: 540,
  render: () => <Row phase="on" />,
  interact: (frame) => {
    frame
      .querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')
      ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, ctrlKey: false }))
  }
})
