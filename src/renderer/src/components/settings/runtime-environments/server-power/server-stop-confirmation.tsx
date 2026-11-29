import type { EnvironmentPowerStopInspection } from '../../../../../../shared/remote-runtime/environment-power/environment-power-stop-inspection'
import { stopActivityLines } from '../../../../../../shared/remote-runtime/environment-power/environment-power-activity-copy'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

export function ServerStopConfirmation({
  name,
  starting,
  inspection,
  onCancel,
  onStop
}: {
  name: string
  starting: boolean
  inspection: EnvironmentPowerStopInspection | null | undefined
  onCancel: () => void
  onStop: () => void
}) {
  const t = useTranslate()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onCancel()
        }
      }}
    >
      <DialogContent surface="security" size="confirm" scrollable initialFocus="cancel">
        <DialogHeader>
          <DialogTitle>
            {t('environmentPower.confirmStop.title', 'Shut down {{name}}?', { name })}
          </DialogTitle>
          <DialogDescription>
            {t(
              'environmentPower.confirmStop.description',
              'Shutting down this server interrupts running sessions in every workspace on it, including other users’ sessions.'
            )}
          </DialogDescription>
        </DialogHeader>
        {(starting || inspection?.starting) && (
          <p className="text-sm">
            {t(
              'environmentPower.confirmStop.afterStart',
              'This server is starting. It will shut down as soon as startup finishes.'
            )}
          </p>
        )}
        <div role="status" className="space-y-1 text-sm text-muted-foreground">
          {inspection === undefined ? (
            <p>
              {t('environmentPower.activity.checking', 'Current activity: checking')}
              <span className="power-progress-dots" aria-hidden="true">
                ...
              </span>
            </p>
          ) : (
            stopActivityLines(inspection, t).map((line) => (
              <p key={line} className="wrap-anywhere">
                {line}
              </p>
            ))
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" data-dialog-cancel onClick={onCancel}>
            {t('environmentPower.cancel', 'Cancel')}
          </Button>
          <Button variant="destructive" disabled={inspection === undefined} onClick={onStop}>
            {t('environmentPower.stop', 'Stop')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
