import type { SharedControlReconnectScheduler } from './remote-runtime-shared-control-reconnect'
import { RemoteRuntimeClientError } from '../remote-runtime-client-error'
import { remoteRuntimeUnavailableError } from '../requests/remote-runtime-request-frames'
import type { RemoteRuntimeSharedControlConnectionOptions } from './remote-runtime-shared-control-types'

type HoldOptions = Pick<
  RemoteRuntimeSharedControlConnectionOptions,
  'isManuallyDisconnected' | 'prepareHostHold'
>

/** A socket that closed is not retried while the user disconnected the server, its VM sleeps
 *  (a retry would be the dial that wakes it, #36363) or it stopped idle (it would relaunch it). */
export async function prepareRetryHold(options: HoldOptions): Promise<() => boolean> {
  const check = await options.prepareHostHold?.()
  return () => Boolean(options.isManuallyDisconnected?.() || check?.())
}

/** Why an open may not dial now, or null when it may: a closed connection, or a sleeping VM
 *  (which also covers a retry timer armed before the sleep and every wait for ready). */
export async function prepareOpenRefusal(
  intentionallyClosed: boolean,
  options: HoldOptions
): Promise<() => RemoteRuntimeClientError | null> {
  const check = await options.prepareHostHold?.()
  return () => {
    if (intentionallyClosed) {
      return remoteRuntimeUnavailableError()
    }
    const hold = check?.()
    return hold ? new RemoteRuntimeClientError(hold.code, hold.message) : null
  }
}

export function schedulePreparedControlRetry(
  options: RemoteRuntimeSharedControlConnectionOptions,
  args: {
    current: () => boolean
    subscriptionCount: () => number
    reconnect: SharedControlReconnectScheduler
    open: () => void
    publish: () => void
  }
): void {
  void prepareRetryHold(options)
    .then((held) => {
      if (!args.current()) {
        return
      }
      args.reconnect.scheduleAfterSocketClose({
        intentionallyClosed: false,
        manuallyDisconnected: held(),
        capabilityPaused: options.isCapabilityPaused?.() ?? false,
        subscriptionCount: args.subscriptionCount(),
        open: args.open
      })
      args.publish()
    })
    .catch(() => {})
}
