import {
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { isRuntimeHostPowerHeld } from '../../../../../shared/remote-runtime/host-status/runtime-host-power'
import { runtimeEnvironmentIdForWorkspaceOwner } from '@/lib/workspace/ownership/resolve-owner'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import type { AppState } from '@/store/types'

export function configuredServerForHost(hostId: ExecutionHostId | undefined): string | null {
  const host = parseExecutionHostId(hostId)
  return host?.kind === 'runtime' && readRuntimeStatuses()?.get(host.environmentId)?.snapshot?.power
    ? host.environmentId
    : null
}

/** A synchronous snapshot read. Passive callers never check the provider or start it. */
export function heldEnvironmentSnapshot(environmentId: string | null) {
  const snapshot = environmentId ? readRuntimeStatuses()?.get(environmentId)?.snapshot : undefined
  const power = snapshot?.power
  return power?.consent === 'granted' && isRuntimeHostPowerHeld(power.phase) ? snapshot : undefined
}

export function isWorkspaceTerminalPrepHeld(
  state: AppState,
  workspaceId: string,
  hostId?: ExecutionHostId
): boolean {
  if (!readRuntimeStatuses()?.size) {
    return false
  }
  const owner = runtimeEnvironmentIdForWorkspaceOwner(state, { workspaceId, hostId })
  return owner.kind === 'resolved' && Boolean(heldEnvironmentSnapshot(owner.environmentId))
}
