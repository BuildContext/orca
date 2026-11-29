import { useTranslate } from '@/i18n/use-translate'
import { useRuntimeHostStatusSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { useEnvironmentPowerActions } from '@/components/settings/runtime-environments/server-power/environment-power-actions'
import {
  canStartEnvironmentPower,
  canStopEnvironmentPower
} from '@/components/settings/runtime-environments/server-power/environment-power-presentation'
import { isRuntimeHostPowerHeld } from '../../../../../../shared/remote-runtime/host-status/runtime-host-power'
import { VmLifecycleMenuItem } from '../../workspace-actions/sleep/WorkspaceVmLifecycleMenuItems'

export function useHostServerPowerMenu(id: string | null, label: string) {
  const t = useTranslate()
  const power = useRuntimeHostStatusSelector(id, (entry) => entry?.snapshot?.power)
  const actions = useEnvironmentPowerActions(id ?? '', label, 'sidebar')
  return {
    held: power?.consent === 'granted' && isRuntimeHostPowerHeld(power.phase),
    items: window.api.runtimeEnvironments.power && (
      <>
        {canStartEnvironmentPower(power) && (
          <VmLifecycleMenuItem
            server
            t={t}
            action="resume"
            disabled={actions.busy}
            onResume={actions.start}
          />
        )}
        {canStopEnvironmentPower(power) && (
          <VmLifecycleMenuItem
            server
            t={t}
            action="suspend"
            disabled={actions.busy}
            onSuspend={actions.confirmStop}
          />
        )}
      </>
    ),
    dialog: actions.dialog
  }
}
