import { memo, useState, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { ChevronRight, FolderTree, Pin } from 'lucide-react-native'
import { DisclosureChevron } from '../../components/list/DisclosureChevron'
import { MobileRepoIcon } from '../../components/icons/MobileRepoIcon'
import { WORKTREE_ROW_LAYOUT } from '../../worktree/row-presentation/worktree-list-row-layout'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import type { Section } from '../../worktree/workspace-list/workspace-list-types'
import { hostScreenStylesSheet } from '../host-screen-styles'
import type { RepoLook } from '../catalog/host-repo-looks'
import { HostPendingCreationRow } from './host-pending-creation-row'
import { projectGroupHeaderIndent } from '../../worktree/project-sections/project-group-indent'
import { useThemedStyles } from '../../theme/themed-styles'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { MobileRelayHost } from '../../../../src/shared/remote-runtime/relay/mobile-relay-hosts-contract'
import {
  canStartServer,
  canStopServer,
  serverPowerLabel
} from '../../worktree/execution-hosts/server-host-power'
import { ConfirmModal } from '../../components/sheets/ConfirmModal'
import { MobileStateButton } from '../../components/feedback/MobileStateView'
import { HostContextPill } from '../../worktree/row-presentation/HostContextPill'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { inspectServerStop } from '../../worktree/execution-hosts/server-power-operations'
import type { EnvironmentPowerStopInspection } from '../../../../src/shared/remote-runtime/environment-power/environment-power-stop-inspection'
import { stopActivityLines } from '../../../../src/shared/remote-runtime/environment-power/environment-power-activity-copy'
import { ProgressLabel } from '../../components/feedback/ProgressLabel'

// Takes the header's own fields, not the section, so a poll that rebuilds sections skips unchanged headers.
export const HostSectionHeader = memo(function HostSectionHeader(props: {
  title: string
  icon: Section['icon']
  isProjectGroup: boolean | undefined
  projectGroupDepth: number | undefined
  pendingCreations: Section['pendingCreations']
  collapseKey: string
  collapsed: boolean
  count: number
  pending: boolean
  groupByRepo: boolean
  repoLook: RepoLook | null | undefined
  powerControls?: ReactNode
  onToggle: (collapseKey: string) => void
}) {
  const styles = useThemedStyles(hostScreenStylesSheet)
  const colors = useMobileColors()
  const pendingCreations = props.pendingCreations?.map((creation) => (
    <HostPendingCreationRow key={creation.key} creation={creation} />
  ))
  if (!props.title) {
    return pendingCreations ? <>{pendingCreations}</> : null
  }
  return (
    <>
      <Pressable
        style={({ pressed }) => [
          styles.sectionHeader,
          props.projectGroupDepth
            ? {
                paddingLeft:
                  WORKTREE_ROW_LAYOUT.indicatorInset +
                  projectGroupHeaderIndent(props.projectGroupDepth)
              }
            : null,
          pressed && { backgroundColor: colors.translucentFill }
        ]}
        onPress={() => props.onToggle(props.collapseKey)}
      >
        <View style={styles.sectionChevron}>
          <DisclosureChevron expanded={!props.collapsed} collapsedDeg={0} expandedDeg={90}>
            <ChevronRight size={12} color={colors.textMuted} />
          </DisclosureChevron>
        </View>
        {props.icon === 'pin' && (
          <Pin size={12} color={colors.textMuted} style={styles.sectionIcon} />
        )}
        {props.groupByRepo && props.isProjectGroup ? (
          <FolderTree size={12} color={colors.textPrimary} style={styles.sectionIcon} />
        ) : props.groupByRepo ? (
          <View style={styles.sectionRepoIcon}>
            <MobileRepoIcon
              repoIcon={props.repoLook?.icon ?? null}
              size={14}
              color={props.repoLook?.color ?? colors.textSecondary}
            />
          </View>
        ) : null}
        <Text style={styles.sectionTitle}>{props.title}</Text>
        <Text style={styles.sectionCount}>{props.count}</Text>
        {props.pending && (
          <ActivityIndicator
            size="small"
            color={colors.textMuted}
            style={styles.sectionPendingSpinner}
          />
        )}
      </Pressable>
      {props.powerControls}
      {pendingCreations}
    </>
  )
})

type PowerAction = (host: MobileRelayHost) => void

/** Also heads the default project-grouped list, where no host disclosure is drawn. */
export function ServerPowerHeader(props: {
  host: MobileRelayHost
  desktop: RpcClient | null
  showName: boolean
  onStart: PowerAction
  onStop: PowerAction
}) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(hostScreenStylesSheet)
  const { host } = props
  if (!host.power) {
    return null
  }
  return (
    <View style={styles.sectionHeader}>
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        {props.showName && (
          <Text style={styles.sectionTitle} numberOfLines={1}>
            {host.label}
          </Text>
        )}
        <HostContextPill
          hostId={host.hostId}
          label={undefined}
          healthLabel={serverPowerLabel(host.power, t)}
        />
      </View>
      {canStartServer(host.power) && (
        <MobileStateButton
          label={t('environmentPower.start', 'Start')}
          onPress={() => props.onStart(host)}
        />
      )}
      {host.power.phase === 'stopping' && (
        <ActivityIndicator size="small" accessibilityLabel={serverPowerLabel(host.power, t)} />
      )}
      {canStopServer(host.power) && (
        <ServerStopControl host={host} desktop={props.desktop} onStop={props.onStop} />
      )}
    </View>
  )
}

// Removing the grant, the host, or the Stop action dismisses any outstanding confirmation.
function ServerStopControl({
  host,
  desktop,
  onStop
}: {
  host: MobileRelayHost
  desktop: RpcClient | null
  onStop: PowerAction
}) {
  const [asking, setAsking] = useState<{
    inspection?: EnvironmentPowerStopInspection | null
    starting: boolean
  } | null>(null)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const stop = t('environmentPower.stop', 'Stop')
  return (
    <>
      <MobileStateButton
        label={stop}
        onPress={() => {
          const request = {
            starting: host.power?.phase === 'starting' || host.power?.phase === 'waiting-for-server'
          }
          setAsking(request)
          void inspectServerStop(desktop, host.hostId)
            .catch(() => null)
            .then((inspection) =>
              setAsking((current) => (current === request ? { ...request, inspection } : current))
            )
        }}
      />
      {asking && (
        <ConfirmModal
          visible
          destructive
          title={t('environmentPower.confirmStop.title', 'Shut down {{name}}?', {
            name: host.label
          })}
          message={t(
            'environmentPower.confirmStop.description',
            'Shutting down this server interrupts running sessions in every workspace on it, including other users’ sessions.'
          )}
          details={
            <View>
              {(asking.starting ||
                asking.inspection?.starting ||
                host.power?.phase === 'starting' ||
                host.power?.phase === 'waiting-for-server') && (
                <Text style={{ color: colors.textPrimary }}>
                  {t(
                    'environmentPower.confirmStop.afterStart',
                    'This server is starting. It will shut down as soon as startup finishes.'
                  )}
                </Text>
              )}
              <Text style={{ color: colors.textSecondary }}>
                {asking.inspection === undefined ? (
                  <ProgressLabel
                    label={
                      t('environmentPower.activity.checking', 'Current activity: checking') + '…'
                    }
                  />
                ) : (
                  stopActivityLines(asking.inspection, t).join('\n')
                )}
              </Text>
            </View>
          }
          confirmDisabled={asking.inspection === undefined}
          confirmLabel={stop}
          onCancel={() => setAsking(null)}
          onConfirm={() => onStop(host)}
        />
      )}
    </>
  )
}
