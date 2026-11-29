import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { isRuntimeHostPowerHeld } from '../../../../../shared/remote-runtime/host-status/runtime-host-power'
import { runtimeEnvironmentIdForWorkspaceOwner } from '@/lib/workspace/ownership/resolve-owner'
import type { RuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-subscriptions'
import type { AppState } from '@/store/types'

/** A synchronous snapshot read. Passive callers never check the provider or start it. */
export function heldSnapshotIn(
  statuses: RuntimeStatuses | undefined,
  environmentId: string | null
) {
  const snapshot = environmentId ? statuses?.get(environmentId)?.snapshot : undefined
  const power = snapshot?.power
  return power?.consent === 'granted' && isRuntimeHostPowerHeld(power.phase) ? snapshot : undefined
}

// Takes statuses from the caller so store slices never import the app store singleton.
export function isWorkspaceTerminalPrepHeld(
  state: AppState,
  statuses: RuntimeStatuses | undefined,
  workspaceId: string,
  hostId?: ExecutionHostId
): boolean {
  if (!statuses?.size) {
    return false
  }
  const owner = runtimeEnvironmentIdForWorkspaceOwner(state, { workspaceId, hostId })
  return owner.kind === 'resolved' && Boolean(heldSnapshotIn(statuses, owner.environmentId))
}
