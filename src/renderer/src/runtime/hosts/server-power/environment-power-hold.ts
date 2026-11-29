import {
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { heldSnapshotIn } from './workspace-terminal-prep-hold'

export function configuredServerForHost(hostId: ExecutionHostId | undefined): string | null {
  const host = parseExecutionHostId(hostId)
  return host?.kind === 'runtime' && readRuntimeStatuses()?.get(host.environmentId)?.snapshot?.power
    ? host.environmentId
    : null
}

export function heldEnvironmentSnapshot(environmentId: string | null) {
  return heldSnapshotIn(readRuntimeStatuses(), environmentId)
}
