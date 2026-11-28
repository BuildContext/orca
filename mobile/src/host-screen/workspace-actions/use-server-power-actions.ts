import { useCallback, useMemo } from 'react'
import type { MobileRelayHost } from '../../../../src/shared/remote-runtime/relay/mobile-relay-hosts-contract'
import { translate as t } from '../../i18n/mobile-i18n'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { RpcRefusedError } from '../../transport/rpc/rpc-refused-error'
import {
  requestConfirmedServerStop,
  requestServerWake
} from '../../worktree/execution-hosts/server-power-operations'

function refusal(error: unknown): string {
  if (error instanceof RpcRefusedError) {
    // The desktop has the authoritative manual-disconnect/permission verdict, not transport health.
    return error.message
  }
  return t('environmentPower.checkBeforeRetry', 'Check server power before retrying.')
}

export function useServerPowerActions(
  desktop: RpcClient | null,
  notice: (message: string) => void
) {
  // Keep duplicate taps on this connection on one request; never cancel a Stop behind a pending open.
  const pending = useMemo(
    () => ({ desktop, wakes: new Map<string, Promise<boolean>>(), stops: new Set<string>() }),
    [desktop]
  )

  const wakeServer = useCallback(
    (host: MobileRelayHost, intent: 'open' | 'start'): Promise<boolean> => {
      if (!pending.desktop || !host.power?.canWake || pending.stops.has(host.hostId)) {
        return Promise.resolve(false)
      }
      const key = `${intent}:${host.hostId}`
      const existing = pending.wakes.get(key)
      if (existing) {
        return existing
      }
      const request = requestServerWake(pending.desktop, host.hostId, intent)
        .then((opening) => {
          switch (opening) {
            case null:
              return false
            case 'up':
              return true
            case 'waking':
              notice(t('environmentPower.phase.waiting', 'Waiting for Orca server…'))
              break
            case 'slept':
              notice(t('environmentPower.openStopped', 'The server is off or shutting down.'))
              break
            case 'wake-failed':
              notice(t('environmentPower.failed.start', 'Start failed'))
              break
          }
          return false
        })
        .catch((error: unknown) => {
          notice(refusal(error))
          return false
        })
        .finally(() => pending.wakes.delete(key))
      pending.wakes.set(key, request)
      return request
    },
    [notice, pending]
  )

  const stopServer = useCallback(
    (host: MobileRelayHost) => {
      if (!pending.desktop || pending.stops.has(host.hostId)) {
        return
      }
      pending.stops.add(host.hostId)
      void requestConfirmedServerStop(pending.desktop, host.hostId)
        .catch((error: unknown) => notice(refusal(error)))
        .finally(() => pending.stops.delete(host.hostId))
    },
    [notice, pending]
  )

  return { wakeServer, stopServer }
}
