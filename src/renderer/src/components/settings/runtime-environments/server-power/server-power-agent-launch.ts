import { launchSetupAgentInWorkspace } from '@/lib/agent-session/launch/environment-setup-agent-launch'
import { resolveOwner } from '@/lib/workspace/ownership/resolve-owner'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { folderWorkspaceKey } from '../../../../../../shared/workspace/identity/workspace-scope'

function isLocal(state: AppState, workspaceId: string): boolean {
  const match = resolveOwner(state, { workspaceId })
  return (
    match.kind === 'resolved' && match.owner.endpoint.kind === 'self' && match.owner.at === 'local'
  )
}

export function localPowerSetupWorkspace(state: AppState): string | null {
  const active = state.activeWorktreeId
  if (active && isLocal(state, active)) {
    return active
  }
  for (const row of state.allWorktrees()) {
    if (!row.isArchived && isLocal(state, row.id)) {
      return row.id
    }
  }
  for (const folder of selectFolderWorkspaces(state)) {
    const id = folderWorkspaceKey(folder.id)
    if (!folder.isArchived && isLocal(state, id)) {
      return id
    }
  }
  return null
}

export function launchServerPowerAgent(workspaceId: string, path: string) {
  const prompt = [
    'Help me draft local commands to manage a paired server. Ask which provider and machine I mean. Do not guess resource identities.',
    'Do not start, stop, deallocate, or test power commands. Do not change Orca settings, permissions, credentials, repository files, or cloud resources.',
    `Write only a JSON draft to this file on this computer: ${JSON.stringify(path)}`,
    'The top-level keys are status, start, and stop. Each value must be {"program":"executable", "args":["one argument per element"]}. No shell splitting. The status command must print exactly one of on, off, starting, stopping, or unknown. Do not include secrets, tokens, environment values, grants or other keys.',
    'Tell me when the draft is ready. I will review the exact commands in Remote servers → Power settings; only I can approve them.'
  ].join('\n')
  return launchSetupAgentInWorkspace(workspaceId, prompt, () =>
    isLocal(useAppStore.getState(), workspaceId)
  )
}
