import type { FolderWorkspace } from '../../../../../shared/folder-workspaces/folder-workspace-types'
import { resumeSleepingAgentSessionsForWorktree } from '@/lib/agent-session/resume/resume-sleeping-agent-session'
import { ensureWebRuntimeWorktreeTerminalAfterWake } from '@/runtime/hosted-terminals/restoration/web-runtime-worktree-terminal-after-wake'
import { activateWebRuntimeSessionWorktree } from '@/runtime/web-session-tabs-sync/actions/web-runtime-worktree-activation'
import { isWebRuntimeSessionActive } from '@/runtime/web-session-tabs-sync/identity/web-runtime-session-environment'
import { useAppStore } from '@/store/index'
import { ensureFolderWorkspaceInitialTerminal } from './initial-surface/folder-workspace-initial-terminal'
import { shouldAutoCreateInitialTerminal } from './initial-surface/initial-terminal'
import { ensureWorktreeHasInitialTerminal } from './initial-surface/worktree-initial-terminal-seeding'
import { gateAndReseedEmptyWorkspace } from './worktree-activation-gated-empty-reseed'
import type { ActivateAndRevealResult } from './worktree-activation-outcome'
import {
  activationProvidesInitialSurface,
  activationSeedsUserDefaultSurface,
  type WorktreeActivationOptions
} from './worktree-activation-surface-selection'
import { workspaceHasSleepingAgentSessions } from './worktree-agent-activation-gate'

export type WorkspaceSurfaceActivation = {
  workspaceId: string
  runtimeEnvironmentId: string | null
  options?: WorktreeActivationOptions
  folderWorkspace?: FolderWorkspace
}

export function hasWorkspaceLaunchWork(opts?: WorktreeActivationOptions): boolean {
  return Boolean(opts?.startup || opts?.setup || opts?.defaultTabs || opts?.issueCommand)
}

/** Only surface work is replayable: never repeat navigation, focus, visit stamps or sidebar reveals. */
export function activateWorkspaceSurfaces({
  workspaceId,
  runtimeEnvironmentId,
  options: opts,
  folderWorkspace
}: WorkspaceSurfaceActivation): ActivateAndRevealResult {
  // The host's worktree.activate resolves a Git checkout, not a folder: folders mirror their own tab stream.
  if (
    !folderWorkspace &&
    opts?.notifyHostRuntime !== false &&
    isWebRuntimeSessionActive(runtimeEnvironmentId)
  ) {
    void activateWebRuntimeSessionWorktree({
      worktreeId: workspaceId,
      environmentId: runtimeEnvironmentId
    })
  }
  const state = useAppStore.getState()
  const hasLaunchWork = hasWorkspaceLaunchWork(opts)
  const providesInitialSurface = activationProvidesInitialSurface(opts)
  const seedUserDefaultSurface = activationSeedsUserDefaultSurface(opts)
  // Decide before resume consumes the sleeping evidence: late inventory must not seed beside a chat.
  const gate =
    !hasLaunchWork &&
    !(folderWorkspace && opts?.backendStartupTerminalSpawned) &&
    (workspaceHasSleepingAgentSessions(state, workspaceId) ||
      (typeof window !== 'undefined' &&
        typeof window.api?.runtime?.call === 'function' &&
        typeof window.api?.pty?.listSessions === 'function' &&
        shouldAutoCreateInitialTerminal(
          state.reconcileWorktreeTabModel(workspaceId).renderableTabCount
        )))
  let primaryTabId: string | null = null
  if (gate) {
    gateAndReseedEmptyWorkspace(workspaceId, {
      callerProvidesSurface: opts?.providesInitialSurface === true,
      seedUserDefaultSurface,
      ...(opts?.initialCwd ? { initialCwd: opts.initialCwd } : {}),
      ...(opts?.executionHostId ? { executionHostId: opts.executionHostId } : {})
    })
  } else {
    resumeSleepingAgentSessionsForWorktree(workspaceId)
    if (folderWorkspace) {
      primaryTabId = ensureFolderWorkspaceInitialTerminal(
        folderWorkspace,
        opts?.startup,
        providesInitialSurface,
        {
          seedUserDefaultSurface,
          setup: opts?.setup,
          backendStartupTerminalSpawned: opts?.backendStartupTerminalSpawned
        }
      )
    } else if (!providesInitialSurface || hasLaunchWork) {
      primaryTabId = ensureWorktreeHasInitialTerminal(
        useAppStore.getState(),
        workspaceId,
        opts?.startup,
        opts?.setup,
        opts?.issueCommand,
        opts?.defaultTabs,
        {
          ...(opts?.worktreeCreationId ? { worktreeCreationId: opts.worktreeCreationId } : {}),
          ...(opts?.backendStartupTerminalSpawned ? { backendStartupTerminalSpawned: true } : {}),
          ...(opts?.createNewTerminalForStartup ? { createNewTerminalForStartup: true } : {}),
          ...(providesInitialSurface ? { callerProvidesSurface: true } : {}),
          ...(seedUserDefaultSurface ? { seedUserDefaultSurface: true } : {}),
          ...(opts?.initialCwd ? { initialCwd: opts.initialCwd } : {}),
          reseedEmptiedWorkspace: !providesInitialSurface
        }
      )
      if (primaryTabId && opts?.initialCwd) {
        useAppStore.getState().queueTabInitialCwd(primaryTabId, opts.initialCwd)
      }
    }
  }
  const startupAccepted =
    opts?.notifyHostRuntime !== false &&
    !opts?.backendStartupTerminalSpawned &&
    opts?.providesInitialSurface !== true &&
    ensureWebRuntimeWorktreeTerminalAfterWake(workspaceId, {
      ...(folderWorkspace || (opts && 'runtimeEnvironmentId' in opts)
        ? { runtimeEnvironmentId }
        : {}),
      startup: opts?.startup,
      agent: opts?.agent
    })
  return { primaryTabId, ...(!folderWorkspace && startupAccepted ? { startupAccepted } : {}) }
}
