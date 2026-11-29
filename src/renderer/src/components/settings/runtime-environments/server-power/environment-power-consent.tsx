import {
  idleShutdownInterval,
  idleShutdownText
} from '../../../../../../shared/remote-runtime/environment-power/idle-shutdown-copy'
import type { EnvironmentPowerConfig } from '../../../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import type { EnvironmentPowerConfigDescriptor } from '../../../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../../ui/button'
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '../../../ui/dialog'
import { powerCommandLabel, powerCommands } from './environment-power-form'

export type EnvironmentPowerPreview = {
  descriptor: EnvironmentPowerConfigDescriptor
  config: EnvironmentPowerConfig
}

// Keep directional and invisible formatting controls visible in the security review.
function literal(value: string[]): string {
  return JSON.stringify(value).replace(
    /[\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
  )
}

export function EnvironmentPowerConsent({
  preview,
  busy,
  onBack,
  onConfirm
}: {
  preview: EnvironmentPowerPreview
  busy: boolean
  onBack: () => void
  onConfirm: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { descriptor, config } = preview
  const enabled = t('environmentPower.allowed', 'Allowed')
  const disabled = t('environmentPower.notAllowed', 'Not allowed')
  return (
    <DialogContent size="list" surface="security" scrollable busy={busy} initialFocus="cancel">
      <DialogHeader>
        <DialogTitle>{t('environmentPower.trustTitle', 'Allow local power commands?')}</DialogTitle>
        <DialogDescription>
          {t(
            'environmentPower.trustNotice',
            'These commands run on this computer, not on the server. Saving runs the status command immediately.'
          )}
        </DialogDescription>
      </DialogHeader>
      <dl className="min-w-0 space-y-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">
            {t('environmentPower.pairedServer', 'Paired server')}
          </dt>
          <dd className="wrap-anywhere font-medium">
            <bdi>{descriptor.name}</bdi>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">
            {t('environmentPower.fingerprint', 'Host key fingerprint')}
          </dt>
          <dd className="wrap-anywhere font-mono text-xs" dir="ltr">
            {descriptor.hostKeyFingerprint}
          </dd>
        </div>
        {powerCommands.map((name) => (
          <div key={name}>
            <dt className="mb-1 text-xs text-muted-foreground">{powerCommandLabel(name, t)}</dt>
            <dd
              className="rounded-md border bg-muted/30 p-2 font-mono text-xs whitespace-pre-wrap wrap-anywhere"
              dir="ltr"
            >
              {literal([config.commands[name].program, ...config.commands[name].args])}
            </dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-muted-foreground">
            {t('environmentPower.passEnv', 'Additional environment variables')}
          </dt>
          <dd className="wrap-anywhere font-mono text-xs" dir="ltr">
            {literal(config.passEnv)}
          </dd>
        </div>
      </dl>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t pt-3 text-xs">
        <dt>{t('environmentPower.autoWake', 'Start when opening a workspace')}</dt>
        <dd>{config.autoWakeOnOpen ? enabled : disabled}</dd>
        <dt>{idleShutdownText(t, 'title')}</dt>
        <dd>
          {config.idleShutdownMinutes === undefined
            ? disabled
            : idleShutdownInterval(t, config.idleShutdownMinutes)}
        </dd>
        <dt>{t('environmentPower.phoneWake', 'Start from phone')}</dt>
        <dd>{config.phone.wake ? enabled : disabled}</dd>
        <dt>{t('environmentPower.phoneStop', 'Stop from phone')}</dt>
        <dd>{config.phone.stop ? enabled : disabled}</dd>
      </dl>
      <DialogFooter>
        <Button variant="ghost" data-dialog-cancel disabled={busy} onClick={onBack}>
          {t('environmentPower.back', 'Back')}
        </Button>
        <Button disabled={busy} onClick={onConfirm}>
          {busy
            ? t('environmentPower.saving', 'Saving…')
            : t('environmentPower.allowSave', 'Allow and save')}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
