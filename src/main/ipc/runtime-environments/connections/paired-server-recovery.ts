import {
  getRemoteRuntimeSharedControlDiagnostics,
  getRuntimeEnvironmentStatusOwner,
  reconnectRemoteRuntimeSharedControlConnection
} from './runtime-environment-request-connections'
import { isRuntimeEnvironmentContactLost } from '../status/runtime-environment-contact-loss'
import { isRuntimeEnvironmentManuallyDisconnected } from '../connectivity/runtime-environment-manual-disconnect'

/** A paired VM server Orca could not reach for minutes, that is not ready now and that the user
 *  did not disconnect. */
export function isPairedServerContactLost(environmentId: string): boolean {
  return (
    isRuntimeEnvironmentContactLost(environmentId) &&
    !isRuntimeEnvironmentManuallyDisconnected(environmentId) &&
    getRemoteRuntimeSharedControlDiagnostics(environmentId)?.state !== 'ready'
  )
}

/** Nothing retried this server's control socket or health probe while its VM slept; reopen them.
 *  On the next turn, once this wake is no longer pending, so the reopen is not refused as waking. */
export function reestablishWokenServer(
  userDataPath: string,
  environmentId: string,
  mayReconnect?: () => boolean
): void {
  setTimeout(async () => {
    try {
      if (mayReconnect && !mayReconnect()) {
        return
      }
      reconnectRemoteRuntimeSharedControlConnection(environmentId)
      void (await getRuntimeEnvironmentStatusOwner(userDataPath, environmentId))
        .refresh({ reconnect: true })
        .catch(() => {})
    } catch (error) {
      console.warn('[paired-server] reconnect after wake failed', error)
    }
  }, 0)
}
