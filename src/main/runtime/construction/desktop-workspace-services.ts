import type { Store } from '../../persistence/loading-store/store'
import type { OrcaRuntimeService } from '../orca-runtime'
import type { RuntimeConstructionDependencies } from './runtime-construction-dependencies'
import { findWorkspaceEphemeralVmRuntime } from '../../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-workspace-runtime'
import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { getRuntimeEnvironmentRegistryRoot } from '../../ipc/runtime-environments/catalog/runtime-environment-registry-root'
import { acceptEphemeralVmWorkspaceWake } from '../../ephemeral-vm/workspace-resume'
import { registerRecipeVmWaker } from '../workspaces/sleep/recipe-vm-waker-registry'
import {
  isRecipeVmSshTargetAsleep,
  setRecipeVmAsleepStoreRoot
} from '../../ephemeral-vm/recipe-vm-asleep'
import { setSshHostAsleepCheck } from '../../ssh/connection/ssh-host-sleep-hold'
import { ArtifactCloudService } from '../../artifacts/artifact-cloud-service'
import { SkillCloudService } from '../../skills/cloud/skill-cloud-package-service'
import { isArtifactSharingEnabled } from '../../../shared/artifacts/artifact-sharing-gate'
import {
  registerEnvironmentPowerService,
  setServerHoldEnabledCheck,
  type EnvironmentPowerService
} from '../hosts/server-power/environment-power-controller-registry'
import { isServerHoldEnabled } from '../../../shared/settings/server-hold-gate'
import {
  desktopEnvironmentPowerService,
  loadEnvironmentPowerHolds,
  monitorDesktopIdleShutdowns,
  disposeEnvironmentPower
} from '../../ipc/runtime-environments/server-power/runtime-environment-power-ports'
import { inspectEnvironmentPowerStop } from '../../ipc/runtime-environments/server-power/runtime-environment-stop-inspection'

import { setPairedServerContactListener } from '../../ipc/runtime-environments/status/runtime-environment-contact-loss'
import { isPairedServerContactLost } from '../../ipc/runtime-environments/connections/paired-server-recovery'

export function installDesktopEnvironmentPower(
  runtime: OrcaRuntimeService,
  store: Store
): () => void {
  setServerHoldEnabledCheck(() => isServerHoldEnabled(store.getSettings()))
  const service: EnvironmentPowerService = {
    ...desktopEnvironmentPowerService,
    inspectStop: (id, source) =>
      inspectEnvironmentPowerStop(
        id,
        source,
        (environmentId, revision) =>
          runtime.pairedServerRows?.activityRows(environmentId, revision) ?? null
      )
  }
  let stopIdleShutdowns: (() => void) | undefined
  let applied: boolean | undefined
  const apply = (): void => {
    const enabled = isServerHoldEnabled(store.getSettings())
    if (enabled === applied) {
      return
    }
    applied = enabled
    if (enabled) {
      registerEnvironmentPowerService(service)
      stopIdleShutdowns = monitorDesktopIdleShutdowns()
      void loadEnvironmentPowerHolds().catch(() => {})
    } else {
      stopIdleShutdowns?.()
      stopIdleShutdowns = undefined
      registerEnvironmentPowerService(undefined)
      disposeEnvironmentPower()
    }
  }
  apply()
  setPairedServerContactListener((id, reached) => {
    const controller = desktopEnvironmentPowerService.controller(id)
    if (controller && (reached || isPairedServerContactLost(id))) {
      controller.contact(reached)
    }
  })
  const unsubscribe = store.onSettingsChanged((updates) => {
    if ('experimentalServerHold' in updates) {
      apply()
    }
  })
  return () => {
    unsubscribe()
    stopIdleShutdowns?.()
    setPairedServerContactListener(undefined)
    registerEnvironmentPowerService(undefined)
    disposeEnvironmentPower()
    setServerHoldEnabledCheck(undefined)
  }
}

export function desktopWorkspaceSleepPlatform(
  store: Store,
  userDataPath: () => string
): RuntimeConstructionDependencies['workspaceSleepPlatform'] {
  return {
    callEnvironment: async (environmentId, method, params, timeoutMs) => {
      const { callRuntimeEnvironment } =
        await import('../../ipc/runtime-environments/requests/runtime-environment-transport-routing')
      return callRuntimeEnvironment(
        getRuntimeEnvironmentRegistryRoot(),
        environmentId,
        method,
        params,
        timeoutMs
      )
    },
    ownsVm: (workspaceId) =>
      findWorkspaceEphemeralVmRuntime(userDataPath(), workspaceId) !== undefined,
    suspendVm: async (workspaceId) => {
      const { suspendEphemeralVmWorkspace } = await import('../../ephemeral-vm/workspace-suspend')
      return suspendEphemeralVmWorkspace(store, workspaceId)
    },
    acceptWake: (workspaceId) => acceptEphemeralVmWorkspaceWake(workspaceId),
    resumeVm: async (workspaceId, request) => {
      const { resumeEphemeralVmWorkspace } = await import('../../ephemeral-vm/workspace-resume')
      return resumeEphemeralVmWorkspace(store, workspaceId, request)
    }
  }
}

export function installDesktopWorkspaceVmWaker(
  runtime: OrcaRuntimeService,
  userDataPath: () => string
): void {
  // Opening a recipe VM's workspace from a client wakes the VM through the runtime's one owner.
  registerRecipeVmWaker({
    state: (workspaceId, suspended) => runtime.workspaceVmState(workspaceId, suspended),
    noteOpened: (workspaceId) => runtime.noteWorkspaceReopened(workspaceId),
    holdOpen: (workspaceId, suspended, timeoutMs, signal) =>
      runtime.holdWorkspaceVmOpen(workspaceId, suspended, timeoutMs, signal),
    openEnvironment: async (selector) => {
      const root = getRuntimeEnvironmentRegistryRoot()
      const [{ openRecipeVmEnvironment }, environment] = await Promise.all([
        import('../../ipc/runtime-environments/managed-orcad/runtime-environment-recipe-vm-wake'),
        resolveEnvironment(root, selector)
      ])
      return openRecipeVmEnvironment(root, environment)
    }
  })
  // A sleeping VM's SSH host takes no background login until its workspace wakes (#36363).
  setRecipeVmAsleepStoreRoot(getRuntimeEnvironmentRegistryRoot)
  setSshHostAsleepCheck((targetId) => isRecipeVmSshTargetAsleep(userDataPath(), targetId))
}

export function configureDesktopCloudServices(
  runtime: OrcaRuntimeService,
  getSettings: () => ReturnType<Store['getSettings']> | undefined,
  userDataPath: string
): void {
  runtime.setArtifactService(
    new ArtifactCloudService(userDataPath, () => isArtifactSharingEnabled(getSettings()))
  )
  runtime.setSkillCloudService(new SkillCloudService(userDataPath))
}
