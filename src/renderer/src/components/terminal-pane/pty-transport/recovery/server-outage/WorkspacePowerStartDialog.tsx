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

export function WorkspacePowerStartDialog({
  host,
  onYes,
  onNo
}: {
  host: string
  onYes: () => void
  onNo: () => void
}) {
  const t = useTranslate()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onNo()
        }
      }}
    >
      <DialogContent size="confirm" surface="security" initialFocus="cancel">
        <DialogHeader>
          <DialogTitle>{t('environmentPower.confirmWake.title', 'Start the server?')}</DialogTitle>
          <DialogDescription>
            {t(
              'environmentPower.confirmWake.description',
              'Start {{name}} to open this workspace.',
              { name: host }
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" data-dialog-cancel onClick={onNo}>
            {t('environmentPower.confirmWake.no', 'No')}
          </Button>
          <Button onClick={onYes}>{t('environmentPower.confirmWake.yes', 'Yes')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
