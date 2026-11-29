import { useState } from 'react'
import { classifyRuntimeEnvironmentHost } from '../../../../../../shared/remote-runtime/host-catalog/runtime-environment-host-kind'
import {
  isEphemeralVmRuntimeEnvironment,
  type PublicKnownRuntimeEnvironment
} from '../../../../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  isRuntimeHostPowerHeld,
  type RuntimeHostPower
} from '../../../../../../shared/remote-runtime/host-status/runtime-host-power'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../../ui/button'
import { ServerRowChip, type ServerRowStatus } from '../../host-rows/ServerListRow'
import { useEnvironmentPowerActions } from './environment-power-actions'
import { EnvironmentPowerDialog } from './environment-power-dialog'
import {
  canStartEnvironmentPower,
  canStopEnvironmentPower,
  environmentPowerFailureLabel,
  environmentPowerLabel
} from './environment-power-presentation'

/** Own the dialogs at row scope, so choosing a menu item can safely unmount the menu. */
export function useRuntimeServerRowPower(
  environment: PublicKnownRuntimeEnvironment,
  snapshot: RuntimeHostPower | undefined,
  managed: boolean,
  actionBusy: boolean
) {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const api =
    !managed &&
    classifyRuntimeEnvironmentHost(environment).kind === 'network' &&
    !environment.connectionDependency &&
    !environment.pendingSshAccessOperation &&
    !isEphemeralVmRuntimeEnvironment(environment)
      ? globalThis.window?.api?.runtimeEnvironments?.power
      : undefined
  const power = api ? snapshot : undefined
  const actions = useEnvironmentPowerActions(environment.id, environment.name, 'settings')
  const held = power?.consent === 'granted' && isRuntimeHostPowerHeld(power.phase)
  const failure = power && environmentPowerFailureLabel(power, t)
  const busy = actions.busy || actionBusy
  const start = canStartEnvironmentPower(power) ? actions.start : undefined
  const status: ServerRowStatus | undefined =
    power && held
      ? {
          label: environmentPowerLabel(power, t),
          tone: power.failure ? 'destructive' : 'muted',
          busy: power.phase !== 'off'
        }
      : undefined

  return {
    held,
    status,
    problem: failure ? { text: failure, destructive: true } : null,
    chip: power && !held ? <ServerRowChip>{environmentPowerLabel(power, t)}</ServerRowChip> : null,
    startButton:
      held && start ? (
        <Button type="button" variant="outline" size="xs" disabled={busy} onClick={start}>
          {t('environmentPower.start', 'Start')}
        </Button>
      ) : null,
    menu: api
      ? {
          open: () => setOpen(true),
          start,
          stop: canStopEnvironmentPower(power) ? actions.confirmStop : undefined,
          busy
        }
      : undefined,
    dialogs: (
      <>
        {open && api ? (
          <EnvironmentPowerDialog
            api={api}
            environmentId={environment.id}
            name={environment.name}
            power={power}
            onClose={() => setOpen(false)}
          />
        ) : null}
        {actions.dialog}
      </>
    )
  }
}
