import type { MobileRelayHost } from '../../../../src/shared/remote-runtime/relay/mobile-relay-hosts-contract'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { relayHostsFeed } from './relay-hosts-feed'

/** An accepted Start can outlive the phone's RPC deadline. Observe the desktop; never send a second Start. */
export async function waitForStartedServer(
  desktop: RpcClient,
  host: MobileRelayHost,
  signal: AbortSignal
): Promise<boolean> {
  const feed = relayHostsFeed(desktop)
  const done = Promise.withResolvers<boolean>()
  const cancel = () => done.resolve(false)
  const inspect = () => {
    const current = feed.getSnapshot()?.find((row) => row.hostId === host.hostId)
    if (
      signal.aborted ||
      desktop.getState() !== 'connected' ||
      !current?.power?.canWake ||
      (host.installationId && host.installationId !== current.installationId) ||
      current.power.failed ||
      current.power.phase === 'stopping'
    ) {
      cancel()
    } else if (current.power.phase === 'on' && current.relay === 'ready') {
      done.resolve(true)
    }
  }
  signal.addEventListener('abort', cancel, { once: true })
  const stop = feed.subscribe(inspect, false)
  const timeout = setTimeout(cancel, 5 * 60_000)
  try {
    inspect()
    return await done.promise
  } finally {
    stop()
    clearTimeout(timeout)
    signal.removeEventListener('abort', cancel)
  }
}
