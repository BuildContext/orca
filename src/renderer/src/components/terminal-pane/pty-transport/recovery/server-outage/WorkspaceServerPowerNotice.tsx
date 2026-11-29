import { useEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { isRuntimeHostContactRevoked } from '../../../../../../../shared/remote-runtime/host-status/runtime-host-status'
import { runtimeEnvironmentIdForWorkspaceOwner } from '@/lib/workspace/ownership/resolve-owner'
import { useRuntimeHostStatusSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { useAppStore } from '@/store/index'
import { useTranslate } from '@/i18n/use-translate'
import { connectRuntimeHostAndReloadProjects } from '@/components/status-bar/host-connections/runtime-environment-explicit-connect'
import { selectRuntimeServerName } from './remote-server-outage'
import { WorkspacePowerNoticeContext } from './workspace-power-notice-context'
import { ServerPowerRecoveryCard, type PowerRecoveryStage } from './ServerPowerRecoveryCard'
import {
  useWorkspacePowerPrompt,
  setWorkspacePowerPrompt,
  takeWorkspacePowerPrompt
} from '@/runtime/hosts/server-power/workspace-power-prompt'
import { WorkspacePowerStartDialog } from './WorkspacePowerStartDialog'

export function WorkspaceServerPowerNotice({
  worktreeId,
  children
}: {
  worktreeId: string | null
  children: ReactNode
}) {
  const environmentId = useAppStore((state) => {
    if (!worktreeId) {
      return null
    }
    const owner = runtimeEnvironmentIdForWorkspaceOwner(state, { workspaceId: worktreeId })
    return owner.kind === 'resolved' ? owner.environmentId : null
  })
  const entry = useRuntimeHostStatusSelector(environmentId, (entry) =>
    entry?.snapshot?.power ? entry : undefined
  )
  const serverHoldEnabled = useAppStore((state) => state.settings?.experimentalServerHold === true)
  const power =
    !serverHoldEnabled || isRuntimeHostContactRevoked(entry) ? undefined : entry?.snapshot?.power
  const host = useAppStore((state) =>
    environmentId ? selectRuntimeServerName(state, environmentId) : ''
  )
  const t = useTranslate()
  const prompt = useWorkspacePowerPrompt()
  const [following, setFollowing] = useState<{ id: string; revision: number } | null>(null)
  const snapshot = entry?.snapshot
  const waking = power?.phase === 'starting' || power?.phase === 'waiting-for-server'
  const same =
    following !== null &&
    following.id === environmentId &&
    following.revision === snapshot?.pairingRevision
  if (environmentId && snapshot && waking && !same) {
    setFollowing({ id: environmentId, revision: snapshot.pairingRevision })
  } else if (
    following &&
    (!same || !power || power.phase === 'off' || power.phase === 'stopping')
  ) {
    setFollowing(null)
  }
  let stage: PowerRecoveryStage | null = null
  if (power?.consent === 'granted' && snapshot) {
    if (
      power.failure &&
      (same || power.failure.stage === 'start' || power.failure.stage === 'readiness')
    ) {
      stage = 'failed'
    } else if (power.phase !== 'on' && power.phase !== 'unknown') {
      stage = power.phase
    } else if (same && power.phase === 'on') {
      stage =
        snapshot.verification === 'verified' && snapshot.transport === 'ready'
          ? 'connected'
          : snapshot.verification === 'unavailable' && snapshot.checkedAt > (power.observedAt ?? 0)
            ? 'failed'
            : 'connecting'
    }
  }
  useEffect(() => {
    if (stage !== 'connected') {
      return
    }
    const timer = setTimeout(() => setFollowing(null), 1500)
    return () => clearTimeout(timer)
  }, [stage, environmentId])
  const start = (confirmed = false) => {
    if (!environmentId) {
      return
    }
    if (!confirmed && worktreeId && snapshot && power?.phase === 'off' && !power.autoWakeOnOpen) {
      setWorkspacePowerPrompt({
        workspaceId: worktreeId,
        environmentId,
        pairingRevision: snapshot.pairingRevision
      })
      return
    }
    if (power?.phase === 'on' && !power.failure) {
      void connectRuntimeHostAndReloadProjects(environmentId)
    } else {
      void window.api.runtimeEnvironments.power
        ?.powerOn({
          environmentId,
          trigger: 'workspace-open',
          expectedPairingRevision: snapshot?.pairingRevision
        })
        .catch(() =>
          toast.error(
            t(
              'environmentPower.startFailed',
              'Could not start {{name}}. Check its power settings.',
              { name: host }
            )
          )
        )
    }
  }
  return (
    <WorkspacePowerNoticeContext.Provider value={stage ? environmentId : null}>
      {children}
      {prompt &&
      worktreeId === prompt.workspaceId &&
      environmentId === prompt.environmentId &&
      snapshot?.pairingRevision === prompt.pairingRevision &&
      power?.consent === 'granted' &&
      power.phase === 'off' ? (
        <WorkspacePowerStartDialog
          host={host}
          onNo={() => takeWorkspacePowerPrompt(prompt)}
          onYes={() => {
            if (takeWorkspacePowerPrompt(prompt)) {
              start(true)
            }
          }}
        />
      ) : null}
      {stage && power ? (
        <ServerPowerRecoveryCard
          stage={stage}
          power={power}
          host={host}
          onStart={window.api.runtimeEnvironments.power ? () => start() : undefined}
        />
      ) : null}
    </WorkspacePowerNoticeContext.Provider>
  )
}
