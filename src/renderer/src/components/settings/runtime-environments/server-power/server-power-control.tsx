import { ChevronDown, Power, PowerOff } from 'lucide-react'
import type { RuntimeHostPower } from '../../../../../../shared/remote-runtime/host-status/runtime-host-power'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import {
  canStartEnvironmentPower,
  canStopEnvironmentPower,
  environmentPowerLabel
} from './environment-power-presentation'

export function ServerPowerControl({
  power,
  name,
  connected,
  checking,
  busy,
  onConnect,
  onDisconnect,
  onStart,
  onStop
}: {
  power: RuntimeHostPower
  name: string
  connected: boolean
  checking: boolean
  busy: boolean
  onConnect: () => void
  onDisconnect: () => void
  onStart: () => void
  onStop: () => void
}) {
  const t = useTranslate()
  const off = power.phase === 'off'
  const transitioning =
    power.phase === 'starting' || power.phase === 'stopping' || power.phase === 'waiting-for-server'
  const start = t('environmentPower.start', 'Start')
  const connect = t('auto.components.settings.RuntimeEnvironmentsPane.connect', 'Connect')
  const disconnect = t('auto.components.settings.RuntimeEnvironmentsPane.disconnect', 'Disconnect')
  return (
    <ButtonGroup>
      <Button
        variant="outline"
        size="xs"
        disabled={busy || transitioning || (!off && checking)}
        aria-label={transitioning ? environmentPowerLabel(power, t) : undefined}
        onClick={off ? onStart : connected ? onDisconnect : onConnect}
      >
        {transitioning ? (
          <LoadingSpinner className="size-3" />
        ) : off ? (
          start
        ) : connected ? (
          disconnect
        ) : (
          connect
        )}
      </Button>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="icon-xs"
            aria-label={t(
              'auto.components.settings.serverList.moreActions',
              'More actions for {{name}}',
              { name }
            )}
          >
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={busy || transitioning || off || checking}
            onSelect={connected ? onDisconnect : onConnect}
          >
            {connected ? disconnect : connect}
          </DropdownMenuItem>
          {canStartEnvironmentPower(power) && (
            <DropdownMenuItem disabled={busy} onSelect={onStart}>
              <Power />
              {start}
            </DropdownMenuItem>
          )}
          {canStopEnvironmentPower(power) && (
            <DropdownMenuItem disabled={busy} onSelect={onStop}>
              <PowerOff />
              {t('environmentPower.stop', 'Stop')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  )
}
