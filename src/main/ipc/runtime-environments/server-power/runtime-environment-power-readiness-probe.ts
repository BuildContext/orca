import type { PairedRuntimeConnection } from '../../../../shared/remote-runtime/pairing/paired-runtime-connection'
import { ELECTRON_REMOTE_RUNTIME_CLIENT_CAPABILITIES } from '../../../../shared/remote-runtime/protocol/electron-remote-runtime-client-capabilities'
import { RemoteRuntimeClientError } from '../../../../shared/remote-runtime/remote-runtime-client-error'
import { sendRemoteRuntimeRequestOnSocket } from '../../../../shared/remote-runtime/requests/remote-runtime-request-socket'
import type { RuntimeStatus } from '../../../../shared/remote-runtime/session-graph/runtime-session-contracts'

/** Bypass the sleeping server's admission gate for this one paired probe, never its shared socket. */
export async function probeEnvironmentPowerReadiness(
  connection: PairedRuntimeConnection,
  signal: AbortSignal
): Promise<boolean> {
  signal.throwIfAborted()
  try {
    const result = await sendRemoteRuntimeRequestOnSocket<RuntimeStatus>(
      connection,
      'status.get',
      undefined,
      3000,
      undefined,
      undefined,
      signal,
      ELECTRON_REMOTE_RUNTIME_CLIENT_CAPABILITIES
    )
    return result.ok || result.error.code === 'unauthorized'
  } catch (error) {
    signal.throwIfAborted()
    return error instanceof RemoteRuntimeClientError && error.code === 'unauthorized'
  }
}
