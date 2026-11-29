import { useCallback, useEffect, useRef } from 'react'
import type { RouteHandoff } from '../../navigation/route-handoff'
import { isRuntimeHostPowerHeld } from '../../../../src/shared/remote-runtime/host-status/runtime-host-power'
import { ORCA_SIDEBAR_INPUTS_IS_MAIN } from '../../../../src/shared/sidebar-list/feed/sidebar-inputs-switch'
import { leaveHostRoute } from '../../host-route-exit'
import { serverUpdateNeededNotice } from '../../host-route-notice'
import { translate } from '../../i18n/mobile-i18n'
import { floatingWorkspaceSessionPath } from '../../session/floating-workspace'
import { holdSessionLeave } from '../../session/session-leave-guard'
import type { ConnectionState } from '../../transport/connection/connection-state'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { workspaceRouteExecutionHost } from '../../worktree/execution-hosts/execution-host-scoped-rpc-client'
import { serverPowerLabel } from '../../worktree/execution-hosts/server-host-power'
import { liveRelayHost } from '../../worktree/execution-hosts/server-power-operations'
import { noteLastVisitedWorktree } from '../../worktree/navigation/last-visited-worktree-by-host'
import { getWorktreeRowIdentity } from '../../worktree/row-presentation/worktree-host-row-identity'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import { worktreeActivate } from '../host-screen-operations'
import type { HostScreenState } from '../use-host-screen-state'
import { useServerPowerActions } from './use-server-power-actions'
import { useConfirmWorkspaceWake } from './use-confirm-workspace-wake'

export type HostWorktreeNavigationInputs = {
  client: RpcClient | null
  connState: ConnectionState
  embedded: boolean
  hostCapabilities: readonly string[]
  hostId: string | undefined
  pathname: string
  router: RouteHandoff
  state: HostScreenState
}

export function useHostWorktreeNavigation(
  {
    client,
    connState,
    embedded,
    hostCapabilities,
    hostId,
    pathname,
    router,
    state
  }: HostWorktreeNavigationInputs,
  clientForRow: (item: Pick<Worktree, 'hostId'>) => RpcClient | null
) {
  const { serverWorkspaces, setOptimisticActiveWorktreeIdentity, setServerNotice } = state
  const { wakeServer, stopServer } = useServerPowerActions(client, setServerNotice)
  const { wakePrompt, confirmWake } = useConfirmWorkspaceWake()
  const navigationIntent = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      navigationIntent.current?.abort()
    },
    [client, connState, hostId, pathname]
  )

  const leaveHost = useCallback(() => {
    if (!holdSessionLeave()) {
      leaveHostRoute(router)
    }
  }, [router])

  // beforeNavigate runs unless the open session holds the leave, so a held tap leaves the target untouched.
  const navigateFromHostList = useCallback(
    (
      target: string,
      selectPane = false,
      beforeNavigate?: () => void,
      prepare?: (signal: AbortSignal) => Promise<boolean>
    ) => {
      navigationIntent.current?.abort()
      const intent = new AbortController()
      navigationIntent.current = intent
      // In the page every replace remounts the open session, even a pane tap, so only a no-op is not a leave.
      const noop = embedded && !selectPane && pathname === (target.split('?')[0] ?? target)
      const held = () => embedded && !noop && holdSessionLeave()
      if (held()) {
        return
      }
      const navigate = () => {
        beforeNavigate?.()
        if (noop) {
          return
        }
        if (!embedded || pathname === `/h/${hostId}`) {
          router.push(target)
        } else {
          router.replace(target)
        }
      }
      if (prepare) {
        // A later press, a closed list or a newly held recording wins over a late ready reply.
        void prepare(intent.signal).then((up) => {
          if (up && !intent.signal.aborted && !held()) {
            navigate()
          }
        })
      } else {
        navigate()
      }
    },
    [embedded, hostId, pathname, router]
  )

  const openWorktreeSession = useCallback(
    // A row not listed yet (a bot's home just made) opens from these fields alone.
    (
      item: Pick<Worktree, 'worktreeId' | 'hostId' | 'displayName' | 'repo'>,
      paneKey?: string,
      source?: 'press'
    ) => {
      navigationIntent.current?.abort()
      const live = liveRelayHost(client, item.hostId)
      const server = live ?? serverWorkspaces.hosts.find((host) => host.hostId === item.hostId)
      if (server?.relay === 'update-needed') {
        setServerNotice(serverUpdateNeededNotice(server.label))
        return
      }
      const routeHost = workspaceRouteExecutionHost(client, hostCapabilities, item.hostId)
      if (routeHost === null) {
        return
      }
      // Only a deliberate press can ask to wake a server. Its own desktop still checks both grants.
      const power = source === 'press' ? live?.power : undefined
      const held = power && isRuntimeHostPowerHeld(power.phase)
      if (held && (!power.canWake || power.phase === 'stopping')) {
        setServerNotice(
          !power.canWake
            ? translate(
                'environmentPower.phoneWakeDenied',
                'This phone cannot start this server. Start it from the paired computer.'
              )
            : serverPowerLabel(power, translate)
        )
        return
      }
      // Use an empty missing hostId: the shell refuses /h//session, whereas the string undefined would name an accepted host.
      const executionHost = routeHost ? `&executionHost=${encodeURIComponent(routeHost)}` : ''
      const pane = paneKey ? `&paneKey=${encodeURIComponent(paneKey)}` : ''
      const target = `/h/${encodeURIComponent(hostId ?? '')}/session/${encodeURIComponent(item.worktreeId)}?name=${encodeURIComponent(item.displayName || item.repo)}${executionHost}${pane}`
      navigateFromHostList(
        target,
        Boolean(paneKey),
        () => {
          // Record this phone’s visit before navigation; a session opened in another page cannot publish its stored write back here.
          if (!ORCA_SIDEBAR_INPUTS_IS_MAIN) {
            setOptimisticActiveWorktreeIdentity(getWorktreeRowIdentity(item))
          } else if (hostId) {
            noteLastVisitedWorktree({
              hostId,
              worktreeId: item.worktreeId,
              executionHost: routeHost
            })
          }
          const rowClient = clientForRow(item)
          if (rowClient && connState === 'connected') {
            void worktreeActivate
              .request(rowClient, {
                worktree: `id:${item.worktreeId}`,
                notifyClients: false,
                navigation: 'caller'
              })
              .catch(() => null)
          }
        },
        held && live
          ? async (signal) => {
              const mustAsk = power.phase === 'off' && power.confirmWakeOnOpen === true
              if (mustAsk && !(await confirmWake(live, signal))) {
                return false
              }
              const current = liveRelayHost(client, live.hostId)
              if (
                signal.aborted ||
                !current?.power?.canWake ||
                (live.installationId && live.installationId !== current.installationId)
              ) {
                return false
              }
              if (current.power.phase === 'on' && current.relay === 'ready') {
                return true
              }
              return wakeServer(
                current,
                mustAsk && current.power.phase === 'off' ? 'start' : 'open',
                signal
              )
            }
          : undefined
      )
    },
    [
      client,
      confirmWake,
      clientForRow,
      connState,
      hostCapabilities,
      hostId,
      navigateFromHostList,
      serverWorkspaces,
      setServerNotice,
      wakeServer
    ]
  )

  const pressWorktreeSession = useCallback(
    (item: Worktree, paneKey?: string) => openWorktreeSession(item, paneKey, 'press'),
    [openWorktreeSession]
  )

  const openFloatingWorkspace = useCallback(() => {
    // The floating sentinel has no worktree record to activate; tabs.list hydrates its host-owned tabs.
    navigateFromHostList(floatingWorkspaceSessionPath(hostId))
  }, [hostId, navigateFromHostList])

  return {
    leaveHost,
    navigateFromHostList,
    openFloatingWorkspace,
    openWorktreeSession,
    pressWorktreeSession,
    wakePrompt,
    wakeServer,
    stopServer
  }
}
