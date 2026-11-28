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
          label={serverPowerLabel(host.power, t)}
          healthLabel={undefined}
        />
      </View>
      {canStartServer(host.power) && (
        <MobileStateButton
          label={t('environmentPower.start', 'Start')}
          onPress={() => props.onStart(host)}
        />
      )}
      {canStopServer(host.power) && <ServerStopControl host={host} onStop={props.onStop} />}
    </View>
  )
}

// Removing the grant, the host, or the Stop action dismisses any outstanding confirmation.
function ServerStopControl({ host, onStop }: { host: MobileRelayHost; onStop: PowerAction }) {
  const [asking, setAsking] = useState(false)
  const t = useMobileTranslation()
  const stop = t('environmentPower.stop', 'Stop')
  return (
    <>
      <MobileStateButton label={stop} onPress={() => setAsking(true)} />
      {asking && (
        <ConfirmModal
          visible
          destructive
          title={t('environmentPower.confirmStop.title', 'Shut down {{name}}?', {
            name: host.label
          })}
          message={t(
            'environmentPower.confirmStop.message',
            'Shutting down interrupts sessions in every workspace, including other users’ sessions. Current activity is unknown.'
          )}
          confirmLabel={stop}
          onCancel={() => setAsking(false)}
          onConfirm={() => onStop(host)}
        />
      )}
    </>
  )
}
