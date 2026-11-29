import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { EnvironmentPowerConfig } from '../../../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import type {
  EnvironmentPowerConfigView,
  RuntimeEnvironmentPowerApi
} from '../../../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import type { RuntimeHostPower } from '../../../../../../shared/remote-runtime/host-status/runtime-host-power'
import { useTranslate } from '@/i18n/use-translate'
import { runWithFinally } from '@/lib/run-with-finally'
import { Button } from '../../../ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '../../../ui/dialog'
import {
  EnvironmentPowerFields,
  readPowerForm,
  readPowerPermissions
} from './environment-power-form'
import { ServerPowerAgentSetup } from './server-power-agent-setup'
import { IdleShutdownStatus } from './idle-shutdown-settings'
import { EnvironmentPowerConsent, type EnvironmentPowerPreview } from './environment-power-consent'
import {
  environmentPowerFailureLabel,
  environmentPowerLabel
} from './environment-power-presentation'

type Props = {
  api: RuntimeEnvironmentPowerApi
  environmentId: string
  name: string
  power?: RuntimeHostPower
  onClose: () => void
}

/** Mounted only while open. Reading the draft or leaving the dialog never runs a provider command. */
export function EnvironmentPowerDialog({
  api,
  environmentId,
  name,
  power,
  onClose
}: Props): React.JSX.Element {
  const t = useTranslate()
  const formId = useId()
  const [view, setView] = useState<EnvironmentPowerConfigView | null>(null)
  const [draft, setDraft] = useState<EnvironmentPowerConfig | null>(null)
  const [preview, setPreview] = useState<EnvironmentPowerPreview | null>(null)
  const [operation, setOperation] = useState<
    'review' | 'save' | 'check' | 'remove' | 'reset' | null
  >(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<RuntimeHostPower | null>(null)
  const [detail, setDetail] = useState<string | undefined>()
  const busy = operation !== null
  const formRef = useRef<HTMLFormElement>(null)
  const edited = useRef(false)
  const [formVersion, setFormVersion] = useState(0)
  const applyCommands = useCallback(
    (commands: EnvironmentPowerConfig['commands'], replace: boolean) => {
      const form = formRef.current
      if (!form || (edited.current && !replace)) {
        return false
      }
      const config = { commands, ...readPowerPermissions(new FormData(form)) }
      edited.current = true
      setDraft(config)
      setFormVersion((previous) => previous + 1)
      return true
    },
    []
  )

  useEffect(() => {
    let current = true
    api
      .getPowerConfig({ environmentId })
      .then((initial) => {
        if (current) {
          setView(initial)
          setDetail(initial.localDetail)
        }
      })
      .catch((cause: unknown) => {
        if (current) {
          setError(cause instanceof Error ? cause.message : String(cause))
        }
      })
    return () => {
      current = false
    }
  }, [api, environmentId])

  async function run(
    kind: NonNullable<typeof operation>,
    action: () => Promise<void>
  ): Promise<void> {
    setOperation(kind)
    setError(null)
    await action().catch((cause: unknown) =>
      setError(cause instanceof Error ? cause.message : String(cause))
    )
    setOperation(null)
  }

  async function persist(reviewed: EnvironmentPowerPreview, consent: boolean): Promise<void> {
    setResult(await api.savePowerConfig({ ...reviewed, consent }))
    const saved = await api.getPowerConfig({ environmentId })
    setView(saved)
    setDraft(null)
    setDetail(saved.localDetail)
  }

  function review(form: HTMLFormElement): void {
    if (!view || busy) {
      return
    }
    void run('review', async () => {
      const config = readPowerForm(form, t)
      const next = await api.getPowerConfig({ environmentId, config })
      if (
        !next.resolvedConfig ||
        next.descriptor.createdAt !== view.descriptor.createdAt ||
        next.descriptor.expectedRevision !== view.descriptor.expectedRevision ||
        next.descriptor.hostKeyFingerprint !== view.descriptor.hostKeyFingerprint
      ) {
        throw new Error(
          t(
            'environmentPower.previewChanged',
            'The server or its power settings changed. Reopen power settings to review the current configuration.'
          )
        )
      }
      const reviewed = { descriptor: next.descriptor, config: next.resolvedConfig }
      if (next.onlyRevokes) {
        await persist(reviewed, false)
      } else {
        setDraft(config)
        setPreview(reviewed)
      }
    })
  }

  function save(): void {
    if (!preview || busy) {
      return
    }
    void run('save', async () => {
      await runWithFinally(
        () => persist(preview, true),
        () => setPreview(null)
      )
    })
  }

  const shownPower = power ?? result
  const failure = shownPower && environmentPowerFailureLabel(shownPower, t)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) {
          onClose()
        }
      }}
    >
      {preview ? (
        <EnvironmentPowerConsent
          preview={preview}
          busy={busy}
          onBack={() => setPreview(null)}
          onConfirm={save}
        />
      ) : (
        <DialogContent key="configure" size="list" surface="security" scrollable busy={busy}>
          <DialogHeader>
            <DialogTitle>{t('environmentPower.configTitle', 'Power settings')}</DialogTitle>
            <DialogDescription>
              {t(
                'environmentPower.configDescription',
                'Configure local commands to check, start, and stop {{name}}.',
                { name }
              )}
            </DialogDescription>
          </DialogHeader>
          {view?.config ? (
            <div className="space-y-2 rounded-md border p-3 text-xs" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {shownPower
                    ? environmentPowerLabel(shownPower, t)
                    : t('environmentPower.configured', 'Power commands configured')}
                </span>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={busy || view.consent !== 'granted'}
                  onClick={() =>
                    void run('check', async () => {
                      const checked = await api.checkPower({ environmentId })
                      setResult(checked.power)
                      setDetail(checked.localDetail)
                    })
                  }
                >
                  {operation === 'check'
                    ? t('environmentPower.checking', 'Checking…')
                    : t('environmentPower.check', 'Check power')}
                </Button>
              </div>
              {view.config.idleShutdownMinutes !== undefined ? (
                <IdleShutdownStatus
                  at={shownPower?.idleShutdownAt}
                  busy={busy}
                  onReset={() => void run('reset', () => api.resetIdleShutdown({ environmentId }))}
                />
              ) : null}
              {view.consent === 'required' ? (
                <p>
                  {t(
                    'environmentPower.rearm',
                    'The paired host key changed. Review and approve the commands again before using them.'
                  )}
                </p>
              ) : null}
              {failure ? <p className="text-destructive">{failure}</p> : null}
              {detail ? (
                <pre
                  className="max-h-32 overflow-y-auto scrollbar-sleek whitespace-pre-wrap wrap-anywhere"
                  dir="auto"
                >
                  {detail}
                </pre>
              ) : null}
            </div>
          ) : null}
          {view ? (
            <form
              id={formId}
              ref={formRef}
              onChange={() => {
                edited.current = true
              }}
              onSubmit={(event) => {
                event.preventDefault()
                review(event.currentTarget)
              }}
            >
              <fieldset disabled={busy} className="min-w-0 space-y-3">
                <ServerPowerAgentSetup
                  api={api}
                  descriptor={view.descriptor}
                  onLaunched={onClose}
                  onApply={applyCommands}
                />
                <EnvironmentPowerFields key={formVersion} config={draft ?? view.config} />
              </fieldset>
            </form>
          ) : !error ? (
            <p className="text-sm text-muted-foreground">
              {t('environmentPower.loading', 'Loading power settings…')}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="wrap-anywhere text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter
            start={
              view?.config ? (
                <Button
                  variant="ghost-destructive"
                  disabled={busy}
                  onClick={() =>
                    void run('remove', async () => {
                      await api.removePowerConfig({ descriptor: view.descriptor })
                      onClose()
                    })
                  }
                >
                  {t('environmentPower.removeConfig', 'Remove power settings')}
                </Button>
              ) : undefined
            }
          >
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              {t('environmentPower.close', 'Close')}
            </Button>
            {view ? (
              <Button type="submit" form={formId} disabled={busy}>
                {operation === 'review'
                  ? t('environmentPower.resolving', 'Resolving commands…')
                  : t('environmentPower.review', 'Review and save…')}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  )
}
