import { powerSetupText } from '../../../../../../shared/remote-runtime/environment-power/environment-power-setup-copy'
import { useEffect, useState } from 'react'
import { Bot } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import type {
  EnvironmentPowerAgentDraft,
  EnvironmentPowerConfigDescriptor,
  RuntimeEnvironmentPowerApi
} from '../../../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import type { EnvironmentPowerConfig } from '../../../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import { localPowerSetupWorkspace, launchServerPowerAgent } from './server-power-agent-launch'

export function ServerPowerAgentSetup({
  api,
  descriptor,
  onApply,
  onLaunched
}: {
  api: RuntimeEnvironmentPowerApi
  descriptor: EnvironmentPowerConfigDescriptor
  onApply: (commands: EnvironmentPowerConfig['commands'], replace: boolean) => boolean
  onLaunched: () => void
}) {
  const t = useTranslate()
  const [state, setState] = useState<EnvironmentPowerAgentDraft | null>(null)
  const [applied, setApplied] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    let timer: number | undefined
    const read = async () => {
      const next = await api.readAgentDraft({ descriptor }).catch(() => null)
      if (!current) {
        return
      }
      setState(next)
      if (next?.state === 'ready') {
        setApplied(onApply(next.commands, false))
      } else if (next) {
        // Only an open dialog with an outstanding agent request reads again; never run the commands.
        timer = window.setTimeout(() => void read(), 2000)
      }
    }
    void read()
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [api, descriptor, onApply])
  async function launch() {
    const workspace = localPowerSetupWorkspace(useAppStore.getState())
    if (!workspace) {
      setError(powerSetupText(t, 'ai.local'))
      return
    }
    setError(null)
    setLaunching(true)
    try {
      const path = await api.beginAgentDraft({ descriptor })
      if (await launchServerPowerAgent(workspace, path)) {
        onLaunched()
      }
    } catch {
      setError(powerSetupText(t, 'ai.failed'))
    } finally {
      setLaunching(false)
    }
  }
  return (
    <div className="space-y-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={launching}
        onClick={() => void launch()}
      >
        <Bot />
        {powerSetupText(t, 'ai.setup')}
      </Button>
      {state?.state === 'ready' && !applied && (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => setApplied(onApply(state.commands, true))}
        >
          {powerSetupText(t, 'ai.apply')}
        </Button>
      )}
      <p className="text-settings-detail text-muted-foreground" aria-live="polite">
        {error ??
          (applied
            ? powerSetupText(t, 'ai.imported')
            : state?.state === 'waiting'
              ? powerSetupText(t, 'ai.waiting')
              : state?.state === 'invalid'
                ? powerSetupText(t, 'ai.invalid')
                : powerSetupText(t, 'ai.help'))}
      </p>
    </div>
  )
}
