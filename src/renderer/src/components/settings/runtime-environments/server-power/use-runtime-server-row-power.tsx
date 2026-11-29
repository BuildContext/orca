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
import { useAppStore } from '@/store/index'
import type { ServerRowStatus } from '../../host-rows/ServerListRow'
import { useEnvironmentPowerActions } from './environment-power-actions'
import { EnvironmentPowerDialog } from './environment-power-dialog'
import {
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
  const serverHoldEnabled = useAppStore((s) => s.settings?.experimentalServerHold === true)
  const api =
    serverHoldEnabled &&
    !managed &&
    classifyRuntimeEnvironmentHost(environment).kind === 'network' &&
    !environment.connectionDependency &&
    !environment.pendingSshAccessOperation &&
    !isEphemeralVmRuntimeEnvironment(environment)
      ? globalThis.window?.api?.runtimeEnvironments?.power
      : undefined
  const power = api ? snapshot : undefined
  const actions = useEnvironmentPowerActions(
    environment.id,
    environment.name,
    'settings',
    power?.phase
  )
  const held = power?.consent === 'granted' && isRuntimeHostPowerHeld(power.phase)
  const failure = power && environmentPowerFailureLabel(power, t)
  const busy = actions.busy || actionBusy
  const status: ServerRowStatus | undefined = power && {
    label: environmentPowerLabel(power, t),
    tone: power.failure ? 'destructive' : power.phase === 'on' ? 'success' : 'muted'
  }

  return {
    held,
    status,
    problem: failure ? { text: failure, destructive: true } : null,
    control:
      power?.consent === 'granted' && api
        ? {
            power,
            name: environment.name,
            busy,
            onStart: actions.start,
            onStop: actions.confirmStop
          }
        : null,
    openSettings: api ? () => setOpen(true) : undefined,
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
