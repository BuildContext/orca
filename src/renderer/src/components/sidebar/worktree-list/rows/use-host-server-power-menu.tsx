import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { useRuntimeHostStatusSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { useEnvironmentPowerActions } from '@/components/settings/runtime-environments/server-power/environment-power-actions'
import {
  canStartEnvironmentPower,
  canStopEnvironmentPower
} from '@/components/settings/runtime-environments/server-power/environment-power-presentation'
import { isRuntimeHostPowerHeld } from '../../../../../../shared/remote-runtime/host-status/runtime-host-power'
import { VmLifecycleMenuItem } from '../../workspace-actions/sleep/WorkspaceVmLifecycleMenuItems'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'

export function useHostServerPowerMenu(id: string | null, label: string) {
  const t = useTranslate()
  const serverHoldEnabled = useAppStore((s) => s.settings?.experimentalServerHold === true)
  const power = useRuntimeHostStatusSelector(id, (entry) =>
    serverHoldEnabled ? entry?.snapshot?.power : undefined
  )
  const actions = useEnvironmentPowerActions(id ?? '', label, 'sidebar', power?.phase)
  return {
    held: power?.consent === 'granted' && isRuntimeHostPowerHeld(power.phase),
    items: window.api.runtimeEnvironments.power && (
      <>
        {power?.phase === 'stopping' && (
          <DropdownMenuItem disabled>
            <LoadingSpinner className="size-3.5" />
            {t('environmentPower.phase.stopping', 'Shutting down…')}
          </DropdownMenuItem>
        )}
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
