import { useRef, useState } from 'react'
import { toast } from 'sonner'
import type { DesktopPowerActionTrigger } from '../../../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import { environmentPowerFailureLabel } from './environment-power-presentation'

type StopTarget = { id: string; label: string }

export function useEnvironmentPowerActions(
  id: string,
  label: string,
  trigger: DesktopPowerActionTrigger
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
  return {
    start,
    busy: stopping.includes(id),
    confirmStop: () => setTarget({ id, label }),
    dialog: target ? (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) {
            setTarget(null)
          }
        }}
      >
        <DialogContent surface="security" size="confirm" initialFocus="cancel">
          <DialogHeader>
            <DialogTitle>
              {t('environmentPower.confirmStop.title', 'Shut down {{name}}?', {
                name: target.label
              })}
            </DialogTitle>
            <DialogDescription>
              {t(
                'environmentPower.confirmStop.description',
                'Shutting down this server interrupts running sessions in every workspace on it, including other users’ sessions.'
              )}
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {t(
              'environmentPower.confirmStop.activityUnknown',
              'Activity across all workspaces could not be verified.'
            )}
          </p>
          <DialogFooter>
            <Button variant="ghost" data-dialog-cancel onClick={() => setTarget(null)}>
              {t('environmentPower.cancel', 'Cancel')}
            </Button>
            <Button variant="destructive" onClick={stop}>
              {t('environmentPower.stop', 'Stop')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    ) : null
  }
}
