import { useId, useState } from 'react'
import {
  MAX_IDLE_SHUTDOWN_MINUTES,
  MIN_IDLE_SHUTDOWN_MINUTES
} from '../../../../../../shared/remote-runtime/environment-power/environment-power-contract'
import {
  idleShutdownDeadline,
  idleShutdownText
} from '../../../../../../shared/remote-runtime/environment-power/idle-shutdown-copy'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { Label } from '../../../ui/label'
import { Switch } from '../../../ui/switch'

export function IdleShutdownFields({ minutes }: { minutes?: number }) {
  const t = useTranslate()
  const id = useId()
  const [enabled, setEnabled] = useState(minutes !== undefined)
  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{idleShutdownText(t, 'title')}</Label>
        <Switch
          id={id}
          checked={enabled}
          onCheckedChange={setEnabled}
          aria-describedby={enabled ? `${id}-warning` : undefined}
        />
      </div>
      {enabled ? (
        <>
          <div className="flex items-center gap-3">
            <Label variant="settings" htmlFor={`${id}-minutes`}>
              {idleShutdownText(t, 'minutes')}
            </Label>
            <Input
              id={`${id}-minutes`}
              name="idleShutdownMinutes"
              type="number"
              min={MIN_IDLE_SHUTDOWN_MINUTES}
              max={MAX_IDLE_SHUTDOWN_MINUTES}
              step={1}
              required
              defaultValue={minutes ?? 30}
              className="w-24"
            />
          </div>
          <p id={`${id}-warning`} className="text-xs text-muted-foreground">
            {idleShutdownText(t, 'warning')}
          </p>
        </>
      ) : null}
    </div>
  )
}

export function IdleShutdownStatus({
  at,
  busy,
  onReset
}: {
  at?: number | null
  busy: boolean
  onReset(): void
}) {
  const t = useTranslate()
  const locale = useIntlLocale()
  if (at == null) {
    return <p className="text-xs text-muted-foreground">{idleShutdownText(t, 'unscheduled')}</p>
  }
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(
    at
  )
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <span>{idleShutdownDeadline(t, time)}</span>
      <Button variant="outline" size="xs" disabled={busy} onClick={onReset}>
        {idleShutdownText(t, 'reset')}
      </Button>
    </div>
  )
}
