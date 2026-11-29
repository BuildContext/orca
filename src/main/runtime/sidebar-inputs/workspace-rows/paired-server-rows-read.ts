import { fetchPairedServerCatalog } from '../../../../shared/sidebar-list/catalog/paired-server-catalog'
import type { MobileDesktopRelayHosts } from '../../mobile-desktop-relay/mobile-desktop-relay-hosts'
import { SERVER_WORKTREE_LIMIT } from '../../mobile-desktop-relay/server-worktree-fetch'
import type { ServerEntry } from './paired-server-rows-state'

export function readPairedServerRows(
  hosts: MobileDesktopRelayHosts,
  entry: ServerEntry,
  readCatalog: boolean
) {
  const call = (method: string, params?: unknown) =>
    hosts.call({ environmentId: entry.environmentId }, method, params, { expected: entry.identity })
  return Promise.all([
    call('worktree.ps', {
      limit: SERVER_WORKTREE_LIMIT,
      supportsWorktreeVisibilitySourceDefaults: true
    }).catch(() => null),
    readCatalog
      ? fetchPairedServerCatalog(entry.environmentId, call, entry.catalog).catch(() => null)
      : null
  ])
}
