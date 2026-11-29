import { takeWorkspaceSwitchWake } from '@/lib/workspace/activation/workspace-switch-user-act'
import { isRuntimeHostPowerHeld } from '../../../../../shared/remote-runtime/host-status/runtime-host-power'
import { isRuntimeHostContactRevoked } from '../../../../../shared/remote-runtime/host-status/runtime-host-status'
import { isWorktreeRetiredByRemoval } from '../../../../../shared/worktree/removal/removal-visibility'
import type { ActivateAndRevealResult } from '@/lib/workspace/activation/worktree-activation-outcome'
import {
  activateWorkspaceSurfaces,
  type WorkspaceSurfaceActivation
} from '@/lib/workspace/activation/worktree-activation-surfaces'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { getRuntimeEnvironmentIdForFolderWorkspace } from '@/lib/workspace/ownership/folder-workspace-runtime-owner'
import { clearWorktreeSleepIntent } from '@/lib/workspace/sleep/worktree-sleep-intent'
import { configuredServerForHost, heldEnvironmentSnapshot } from './environment-power-hold'
import { useAppStore } from '@/store/index'
import {
  readRuntimeStatuses,
  subscribeAppStoreWithStatuses
} from '@/store/slices/runtime-status/views/runtime-status-owner'
import type { AppState } from '@/store/types'
import { setWorkspacePowerPrompt } from './workspace-power-prompt'

type HeldActivation = WorkspaceSurfaceActivation & {
  runtimeEnvironmentId: string
  pairingRevision: number
}
// This window has one selection. Its deferred work is never persisted or synthesized by recovery.
let held: HeldActivation | null = null

function stillSelected(state: AppState, activation: WorkspaceSurfaceActivation): boolean {
  return (
    state.activeView === 'terminal' &&
    !state.activePendingCreationId &&
    state.activeWorktreeId === activation.workspaceId &&
    state.activeWorkspaceExecutionHostId === (activation.options?.executionHostId ?? null)
  )
}

function stillOwnedByEnvironment(state: AppState, activation: WorkspaceSurfaceActivation): boolean {
  const { workspaceId, options, folderWorkspace, runtimeEnvironmentId } = activation
  const worktree = state.getKnownWorktreeById(workspaceId, options?.executionHostId)
  if (!worktree || isWorktreeRetiredByRemoval(worktree)) {
    return false
  }
  const owner = folderWorkspace
    ? getRuntimeEnvironmentIdForFolderWorkspace(state, folderWorkspace.id, options?.executionHostId)
    : (configuredServerForHost(options?.executionHostId) ??
      runtimeEnvironmentIdOrLocalUnlessTwin(state, workspaceId))
  return owner === runtimeEnvironmentId
}

export function activateWorkspaceWhenPowered(
  activation: WorkspaceSurfaceActivation
): ActivateAndRevealResult {
  const { runtimeEnvironmentId, options } = activation
  if (useAppStore.getState().settings?.experimentalServerHold !== true) {
    held = null
    setWorkspacePowerPrompt(null)
    return activateWorkspaceSurfaces(activation)
  }
  const snapshot = heldEnvironmentSnapshot(runtimeEnvironmentId)
  if (!runtimeEnvironmentId || !snapshot) {
    held = null
    setWorkspacePowerPrompt(null)
    if (
      runtimeEnvironmentId &&
      options?.navigationIntent === 'user-open' &&
      readRuntimeStatuses().get(runtimeEnvironmentId)?.snapshot?.power?.idleShutdownAt !==
        undefined &&
      !useAppStore.getState().isNavigatingHistory &&
      takeWorkspaceSwitchWake(activation.workspaceId, 'idle-shutdown')
    ) {
      void window.api?.runtimeEnvironments?.power
        ?.resetIdleShutdown({ environmentId: runtimeEnvironmentId })
        .catch(() => {})
    }
    return activateWorkspaceSurfaces(activation)
  }
  const state = useAppStore.getState()
  if (
    !stillSelected(state, activation) ||
    !stillOwnedByEnvironment(state, activation) ||
    isRuntimeHostContactRevoked({ snapshot })
  ) {
    held = null
    setWorkspacePowerPrompt(null)
    return { primaryTabId: null }
  }
  // A plain second click while waking must not lose a creation's startup payload or surface owner.
  const retainedOptions =
    held?.workspaceId === activation.workspaceId &&
    held.runtimeEnvironmentId === runtimeEnvironmentId &&
    held.pairingRevision === snapshot.pairingRevision &&
    held.options?.executionHostId === options?.executionHostId
      ? { ...held.options, ...options }
      : options
  const pending: HeldActivation = {
    ...activation,
    options: retainedOptions,
    runtimeEnvironmentId,
    pairingRevision: snapshot.pairingRevision
  }
  held = pending
  // History replay also carries user-open for default surfaces; it is not a request to power on a machine.
  if (
    options?.navigationIntent === 'user-open' &&
    !state.isNavigatingHistory &&
    takeWorkspaceSwitchWake(activation.workspaceId, 'server-power')
  ) {
    if (snapshot.power?.phase === 'off' && !snapshot.power.autoWakeOnOpen) {
      setWorkspacePowerPrompt({
        workspaceId: activation.workspaceId,
        environmentId: runtimeEnvironmentId,
        pairingRevision: snapshot.pairingRevision
      })
      return { primaryTabId: null }
    }
    // Main rechecks consent and manual disconnect and coalesces concurrent opens. Only snapshots release work.
    void window.api?.runtimeEnvironments?.power
      ?.openPowered({ environmentId: runtimeEnvironmentId })
      .catch(() => {
        if (held === pending) {
          held = null
        }
      })
  }
  return { primaryTabId: null }
}

export function subscribeWorkspacePowerRelease(): () => void {
  return subscribeAppStoreWithStatuses((state, _previous, statuses, previousStatuses) => {
    const pending = held
    if (!pending) {
      return
    }
    if (!stillSelected(state, pending)) {
      held = null
      setWorkspacePowerPrompt(null)
      return
    }
    const id = pending.runtimeEnvironmentId
    const entry = statuses.get(id)
    if (entry === previousStatuses.get(id)) {
      return
    }
    const snapshot = entry?.snapshot
    const power = snapshot?.power
    if (
      snapshot?.pairingRevision !== pending.pairingRevision ||
      power?.consent !== 'granted' ||
      isRuntimeHostContactRevoked(entry)
    ) {
      held = null
      setWorkspacePowerPrompt(null)
      return
    }
    if (power.phase !== 'off') {
      setWorkspacePowerPrompt(null)
    }
    if (
      isRuntimeHostPowerHeld(power.phase) ||
      power.failure?.stage === 'start' ||
      power.failure?.stage === 'readiness' ||
      (power.phase === 'unknown' && power.failure)
    ) {
      return
    }
    // Consume before touching the store: seeding publishes nested writes synchronously.
    held = null
    if (power.phase === 'on' && stillOwnedByEnvironment(state, pending)) {
      clearWorktreeSleepIntent(pending.workspaceId)
      activateWorkspaceSurfaces(pending)
    }
  })
}
