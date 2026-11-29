import type { RuntimeHostPower } from '../../../../../../../shared/remote-runtime/host-status/runtime-host-power'
import {
  environmentPowerFailureLabel,
  environmentPowerLabel
} from '@/components/settings/runtime-environments/server-power/environment-power-presentation'
import { useTranslate } from '@/i18n/use-translate'
import { RemoteRuntimeRecoveryCard } from '../../remote-runtime/recovery/RemoteRuntimeRecoveryCard'

export type PowerRecoveryStage =
  | 'off'
  | 'stopping'
  | 'starting'
  | 'waiting-for-server'
  | 'connecting'
  | 'connected'
  | 'failed'

export function ServerPowerRecoveryCard({
  stage,
  power,
  host,
  onStart
}: {
  stage: PowerRecoveryStage
  power: RuntimeHostPower
  host: string
  onStart?: () => void
}) {
  const t = useTranslate()
  const title =
    stage === 'failed'
      ? t('environmentPower.failed.start', 'Start failed')
      : stage === 'connected'
        ? t('auto.components.settings.RuntimeEnvironmentsPane.serverConnected', 'Connected')
        : stage === 'connecting'
          ? t('auto.components.settings.serverList.connecting', 'Connecting…')
          : environmentPowerLabel(power, t)
  const pending =
    stage === 'stopping' ||
    stage === 'starting' ||
    stage === 'waiting-for-server' ||
    stage === 'connecting'
  const reason =
    stage !== 'failed'
      ? null
      : !power.failure || power.failure.reason === 'unreachable'
        ? t('environmentPower.failed.readiness', 'Server not reachable')
        : environmentPowerFailureLabel(power, t)
  return (
    <RemoteRuntimeRecoveryCard
      icon={stage === 'connected' ? 'connected' : pending ? 'retrying' : 'stopped'}
      title={
        pending ? (
          <>
            {title.replace(/…$/, '')}
            <span aria-hidden="true" className="power-progress-dots">
              ...
            </span>
          </>
        ) : (
          title
        )
      }
      body={reason ? `${host} · ${reason}` : host}
      data={{ 'data-server-power-recovery': stage }}
      action={
        onStart && (stage === 'off' || stage === 'failed')
          ? {
              label:
                stage === 'failed'
                  ? t('auto.components.settings.serverList.retry', 'Retry')
                  : t('environmentPower.start', 'Start'),
              onClick: onStart
            }
          : null
      }
    />
  )
}
