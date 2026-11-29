import { useRef, useState } from 'react'
import { toast } from 'sonner'
import type { DesktopPowerActionTrigger } from '../../../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import type { EnvironmentPowerStopInspection } from '../../../../../../shared/remote-runtime/environment-power/environment-power-stop-inspection'
import type { RuntimeHostPowerPhase } from '../../../../../../shared/remote-runtime/host-status/runtime-host-power'
import { ServerStopConfirmation } from './server-stop-confirmation'
import { useTranslate } from '@/i18n/use-translate'
import { environmentPowerFailureLabel } from './environment-power-presentation'

type StopTarget = {
  id: string
  label: string
  starting: boolean
  inspection?: EnvironmentPowerStopInspection | null
}

export function useEnvironmentPowerActions(
  id: string,
  label: string,
  trigger: DesktopPowerActionTrigger,
  phase?: RuntimeHostPowerPhase
) {
  const t = useTranslate()
  const [target, setTarget] = useState<StopTarget | null>(null)
  const [stopping, setStopping] = useState<readonly string[]>([])
  const starting = useRef<Set<string> | null>(null)
  const start = (): void => {
    const api = window.api.runtimeEnvironments.power
    if (!api || starting.current?.has(id) || stopping.includes(id)) {
      return
    }
    if (!starting.current) {
      starting.current = new Set()
    }
    starting.current.add(id)
    void api
      .powerOn({ environmentId: id, trigger })
      .then((result) => {
        if (result === 'wake-failed') {
          toast.error(
            t(
              'environmentPower.startFailed',
              'Could not start {{name}}. Check its power settings.',
              { name: label }
            )
          )
        }
      })
      .catch((error: unknown) =>
        toast.error(error instanceof Error ? error.message : String(error))
      )
      .finally(() => {
        starting.current?.delete(id)
      })
  }
  const stop = (): void => {
    const api = window.api.runtimeEnvironments.power
    if (!target || !api || stopping.includes(target.id)) {
      return
    }
    setStopping((ids) => [...ids, target.id])
    setTarget(null)
    void api
      .powerOff({ environmentId: target.id, trigger, acknowledgeAllWorkspaces: true })
      .then((power) => {
        const message = environmentPowerFailureLabel(power, t)
        if (message) {
          toast.error(message)
        }
      })
      .catch((error: unknown) =>
        toast.error(error instanceof Error ? error.message : String(error))
      )
      .finally(() => setStopping((ids) => ids.filter((item) => item !== target.id)))
  }
  const confirmStop = () => {
    const api = window.api.runtimeEnvironments.power
    if (!api) {
      return
    }
    const next: StopTarget = {
      id,
      label,
      starting: phase === 'starting' || phase === 'waiting-for-server'
    }
    setTarget(next)
    void api
      .inspectPowerStop({ environmentId: id, trigger })
      .catch(() => null)
      .then((inspection) => {
        setTarget((current) => (current === next ? { ...next, inspection } : current))
      })
  }
  return {
    start,
    busy: stopping.includes(id),
    confirmStop,
    dialog:
      target && target.id === id ? (
        <ServerStopConfirmation
          name={target.label}
          starting={target.starting || phase === 'starting' || phase === 'waiting-for-server'}
          inspection={target.inspection}
          onCancel={() => setTarget(null)}
          onStop={stop}
        />
      ) : null
  }
}
