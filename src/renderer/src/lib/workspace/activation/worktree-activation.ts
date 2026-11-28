import { isWorktreeRetiredByRemoval } from '../../../../../shared/worktree/removal/removal-visibility'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '../ownership/worktree-runtime-owner'
import { noteUserWorkspaceOpen } from './workspace-switch-user-act'
import { useAppStore } from '@/store/index'
import { activateWorkspaceWhenPowered } from '@/runtime/hosts/server-power/environment-power-user-open'
import { hasWorkspaceLaunchWork } from './worktree-activation-surfaces'
import { registerWorktreeActivation } from '@/lib/workspace/activation/worktree-activation-nav-registration'
import {
  folderWorkspaceKey,
  parseWorkspaceKey
} from '../../../../../shared/workspace/identity/workspace-scope'
import { notifyBlockedFolderWorkspacePath } from '../paths/folder-workspace-path-status'
import { blocksFolderWorkspaceActivation } from '../../../../../shared/folder-workspaces/folder-workspace-path-status'
import {
  findFolderWorkspaceOwner,
  getRuntimeEnvironmentIdForFolderWorkspace
} from '../ownership/folder-workspace-runtime-owner'
import '../../../../../shared/folder-workspaces/folder-workspace-execution-host'
import { getFolderWorkspaceHostId } from '../../../../../shared/folder-workspaces/folder-workspace-host-id'
import { applyWorktreeNavViewEntry } from '@/lib/workspace/activation/worktree-nav-view-history-replay'
import type { WorktreeActivationOptions } from './worktree-activation-surface-selection'
import {
  isWorktreeInHiddenProject,
  liftSidebarFiltersHidingWorktree
} from './worktree-activation-sidebar-filters'
import { isFloatingWorkspaceId } from '../../../../../shared/workspace/identity/floating-workspace-worktree'
import { revealFloatingWorkspacePanel } from '../../../components/floating-terminal/workspace/floating-workspace-panel-reveal'
import { findPendingWorktreeCreationId } from '../creation/pending-worktree-creation'
import {
  buildActivationStateTransition,
  markVisited,
  readPreviousActive,
  recordShownTabFocus
} from './worktree-activation-visit'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'

import {
  workspaceActivationResult,
  type WorkspaceActivationOutcome,
  type FolderWorkspaceActivationOptions,
  type WorkspaceRevealOptions
} from '@/lib/workspace/activation/worktree-activation-outcome'

export function activateAndRevealFolderWorkspaceWithOutcome(
  folderWorkspaceId: string,
  opts?: FolderWorkspaceActivationOptions
): WorkspaceActivationOutcome {
  const state = useAppStore.getState()
  const folderWorkspaceOwner = findFolderWorkspaceOwner(
    state,
    folderWorkspaceId,
    opts?.executionHostId
  )
  const folderWorkspace = selectFolderWorkspaces(state).find(
    (workspace) => workspace === folderWorkspaceOwner
  )
  if (!folderWorkspace) {
    return { refused: { reason: 'workspace-missing', failureNotified: false } }
  }
  const runtimeEnvironmentId =
    opts && 'runtimeEnvironmentId' in opts
      ? (opts.runtimeEnvironmentId ?? null)
      : getRuntimeEnvironmentIdForFolderWorkspace(state, folderWorkspaceId, opts?.executionHostId)
  const pathStatus = state.getFreshFolderWorkspacePathStatus(
    {
      scope: 'folder-workspace',
      folderWorkspaceId
    },
    { runtimeEnvironmentId }
  )
  if (blocksFolderWorkspaceActivation(pathStatus)) {
    notifyBlockedFolderWorkspacePath(pathStatus, folderWorkspace.folderPath)
    return { refused: { reason: 'path-blocked', failureNotified: true } }
  }

  if (state.activeView !== 'terminal') {
    state.setActiveView('terminal')
  }

  const previousActive = readPreviousActive(state)
  state.setActiveFolderWorkspace(folderWorkspaceId, opts?.executionHostId)

  const workspaceKey = folderWorkspaceKey(folderWorkspaceId)
  markVisited(state, workspaceKey, previousActive, opts?.executionHostId, opts?.navigationIntent)
  if (!state.isNavigatingHistory) {
    state.recordWorktreeVisit(workspaceKey)
  }
  const opened = activateWorkspaceWhenPowered({
    workspaceId: workspaceKey,
    runtimeEnvironmentId,
    options: opts,
    folderWorkspace
  })

  if (opts?.showWorkspaceList) {
    state.setSidebarBody('workspaces')
  }
  if (opts?.revealInSidebar !== false) {
    state.revealWorktreeInSidebar(workspaceKey, {
      executionHostId:
        opts?.executionHostId ?? getFolderWorkspaceHostId(folderWorkspace, state.projectGroups),
      ...(opts?.sidebarRevealBehavior ? { behavior: opts.sidebarRevealBehavior } : {})
    })
  }

  recordShownTabFocus(useAppStore.getState(), workspaceKey)

  return { opened }
}

export function activateAndRevealWorktreeWithOutcome(
  worktreeId: string,
  opts?: WorktreeActivationOptions
): WorkspaceActivationOutcome {
  const state = useAppStore.getState()
  // The floating workspace owns a separate panel, never the main window's selection.
  if (isFloatingWorkspaceId(worktreeId)) {
    revealFloatingWorkspacePanel(state)
    return { opened: { primaryTabId: null } }
  }
  const wt = state.getKnownWorktreeById(worktreeId, opts?.executionHostId)
  if (!wt || isWorktreeRetiredByRemoval(wt)) {
    return { refused: { reason: 'workspace-missing', failureNotified: false } }
  }
  const pendingCreationId = findPendingWorktreeCreationId(state.pendingWorktreeCreations, wt.id)
  // Why: a checkout published mid-create shows its creation progress until that creation hands off.
  if (pendingCreationId && opts?.worktreeCreationId !== pendingCreationId) {
    state.setActivePendingWorktreeCreation(pendingCreationId)
    state.updatePendingWorktreeCreation(pendingCreationId, { loaderVisible: true })
    state.setActiveView('terminal')
    return { opened: { primaryTabId: null } }
  }
  // Why: a plain reselect should still reveal the sidebar row but must not restamp focus recency or wake persistence.
  const isPlainAlreadyActiveTerminal =
    !hasWorkspaceLaunchWork(opts) &&
    state.activeRepoId === wt.repoId &&
    state.activeWorktreeId === worktreeId &&
    state.activeWorkspaceExecutionHostId === (opts?.executionHostId ?? null) &&
    state.activeView === 'terminal'

  if (state.activeView !== 'terminal') {
    state.setActiveView('terminal')
  }
  noteUserWorkspaceOpen(worktreeId, opts?.navigationIntent)

  state.setActiveWorktree(
    worktreeId,
    opts?.executionHostId,
    buildActivationStateTransition(state, worktreeId, {
      repoId: wt.repoId,
      // Why: Cmd+J focus recency (docs/cmd-j-empty-query-ordering.md); a plain reselect must not restamp it.
      stampsVisit: !isPlainAlreadyActiveTerminal,
      nextHostId: opts?.executionHostId ?? null
    })
  )
  const postActivationState = useAppStore.getState()
  const ownerRuntimeEnvironmentId =
    opts && 'runtimeEnvironmentId' in opts
      ? (opts.runtimeEnvironmentId ?? null)
      : runtimeEnvironmentIdOrLocalUnlessTwin(postActivationState, wt.id)
  const opened = activateWorkspaceWhenPowered({
    workspaceId: worktreeId,
    runtimeEnvironmentId: ownerRuntimeEnvironmentId,
    options: opts
  })

  if (opts?.showWorkspaceList) {
    state.setSidebarBody('workspaces')
  }
  // No sidebar card to reveal; lifting filters for it would only discard the user's.
  const inHiddenProject = isWorktreeInHiddenProject(wt)
  if (opts?.clearSidebarFilters !== false && !inHiddenProject) {
    liftSidebarFiltersHidingWorktree(wt)
  }

  if (opts?.revealInSidebar !== false && !inHiddenProject) {
    if (opts?.sidebarRevealBehavior || opts?.executionHostId) {
      state.revealWorktreeInSidebar(worktreeId, {
        ...(opts.sidebarRevealBehavior ? { behavior: opts.sidebarRevealBehavior } : {}),
        ...(opts.executionHostId ? { executionHostId: opts.executionHostId } : {})
      })
    } else {
      state.revealWorktreeInSidebar(worktreeId)
    }
  }

  recordShownTabFocus(useAppStore.getState(), worktreeId)

  return { opened }
}

/** Dispatch sidebar IDs through folder/worktree entry points; folder routing enforces missing/unmounted/disconnected path guards (#10716). */
export function activateAndRevealWorkspaceWithOutcome(
  workspaceId: string,
  opts?: WorkspaceRevealOptions
): WorkspaceActivationOutcome {
  const workspaceScope = parseWorkspaceKey(workspaceId)
  if (workspaceScope?.type !== 'folder') {
    return activateAndRevealWorktreeWithOutcome(workspaceId, opts)
  }
  return activateAndRevealFolderWorkspaceWithOutcome(workspaceScope.folderWorkspaceId, opts)
}

export function activateAndRevealFolderWorkspace(
  ...args: Parameters<typeof activateAndRevealFolderWorkspaceWithOutcome>
) {
  return workspaceActivationResult(activateAndRevealFolderWorkspaceWithOutcome(...args))
}

export function activateAndRevealWorktree(
  ...args: Parameters<typeof activateAndRevealWorktreeWithOutcome>
) {
  return workspaceActivationResult(activateAndRevealWorktreeWithOutcome(...args))
}

export function activateAndRevealWorkspace(
  ...args: Parameters<typeof activateAndRevealWorkspaceWithOutcome>
) {
  return workspaceActivationResult(activateAndRevealWorkspaceWithOutcome(...args))
}

// Register here to avoid the @/store nav-history → activation import cycle.
registerWorktreeActivation(activateAndRevealWorkspace, applyWorktreeNavViewEntry)
