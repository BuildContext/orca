import { callRuntimeEnvironment } from '../requests/runtime-environment-transport-routing'
import { getRuntimeEnvironmentRegistryRoot } from '../catalog/runtime-environment-registry-root'

export type ActivityQuery = (method: string, params: unknown) => Promise<unknown>

export function environmentActivityQuery(
  environmentId: string,
  pairingRevision: number,
  signal?: AbortSignal,
  runtimeId?: string
): ActivityQuery {
  return async (method, params) => {
    const reply = await callRuntimeEnvironment(
      getRuntimeEnvironmentRegistryRoot(),
      environmentId,
      method,
      params,
      5000,
      pairingRevision,
      undefined,
      { background: true, signal, expectedEnvironmentRuntimeId: runtimeId }
    ).catch(() => null)
    return reply?.ok && (!runtimeId || reply._meta.runtimeId === runtimeId) ? reply.result : null
  }
}
