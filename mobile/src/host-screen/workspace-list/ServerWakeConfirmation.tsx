import { useEffect } from 'react'
import { ConfirmModal } from '../../components/sheets/ConfirmModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { MobileRelayHost } from '../../../../src/shared/remote-runtime/relay/mobile-relay-hosts-contract'

export function ServerWakeConfirmation({
  prompt,
  current
}: {
  prompt: { host: MobileRelayHost; yes: () => void; no: () => void }
  current?: MobileRelayHost
}) {
  const t = useMobileTranslation()
  const allowed =
    current?.power?.canWake === true &&
    (!prompt.host.installationId || current.installationId === prompt.host.installationId)
  useEffect(() => {
    if (!allowed) {
      prompt.no()
    }
  }, [allowed, prompt])
  return allowed ? (
    <ConfirmModal
      visible
      title={t('environmentPower.confirmWake.title', 'Start the server?')}
      message={t(
        'environmentPower.confirmWake.description',
        'Start {{name}} to open this workspace.',
        { name: prompt.host.label }
      )}
      confirmLabel={t('environmentPower.confirmWake.yes', 'Yes')}
      cancelLabel={t('environmentPower.confirmWake.no', 'No')}
      onConfirm={prompt.yes}
      onCancel={prompt.no}
    />
  ) : null
}
