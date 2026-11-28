import type { KnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  assertRuntimeHostAdmitted,
  RECIPE_VM_HOLD,
  WSL_IDLE_STOP_HOLD,
  type RuntimeHostHold
} from '../../../shared/remote-runtime/host-status/runtime-host-hold'
import {
  isRecipeVmEnvironmentAsleep,
  prepareRecipeVmServerSleepCheck
} from '../../ephemeral-vm/recipe-vm-asleep'
import { isWslHostIdleStopped } from '../../wsl/host-lifecycle/wsl-host-idle-stop'
import { isWslOrcadEnvironmentId } from '../../wsl/orcad/wsl-orcad-environment-id'

import { getEnvironmentPowerController } from './server-power/environment-power-controller-registry'
import { runtimeHostPowerRefusal } from '../../../shared/remote-runtime/environment-power/environment-power-contract'

import type { RuntimeRequestGuard } from '../../../shared/remote-runtime/rpc/runtime-rpc-envelope'

export type HostHoldCheck = () => RuntimeHostHold | null

function hostHold(
  environmentId: string,
  asleep: boolean,
  edge: 'shared-control' | 'transport'
): RuntimeHostHold | null {
  // Only shared control treats WSL idle-stop as a refusal; requests and phones have their own wake policy.
  if (
    edge === 'shared-control' &&
    isWslOrcadEnvironmentId(environmentId) &&
    isWslHostIdleStopped(environmentId)
  ) {
    return WSL_IDLE_STOP_HOLD
  }
  if (asleep) {
    return RECIPE_VM_HOLD
  }
  const power = getEnvironmentPowerController(environmentId)?.read()
  const refusal = power && runtimeHostPowerRefusal(power)
  return refusal ? { source: 'server-power', code: refusal.code, message: refusal.message } : null
}

export function runtimeHostTransportHold(
  root: string,
  environment: KnownRuntimeEnvironment
): RuntimeHostHold | null {
  return hostHold(environment.id, isRecipeVmEnvironmentAsleep(root, environment), 'transport')
}

export async function prepareRuntimeHostHold(
  environmentId: string,
  edge: 'shared-control' | 'transport'
): Promise<HostHoldCheck> {
  const asleep = await prepareRecipeVmServerSleepCheck(environmentId)
  return () => hostHold(environmentId, asleep(), edge)
}

export function guardServerPowerDial(
  environmentId: string,
  existing?: RuntimeRequestGuard
): RuntimeRequestGuard | undefined {
  if (!getEnvironmentPowerController(environmentId)) {
    return existing
  }
  return async (connection) => {
    const commit = await existing?.(connection)
    return () => {
      const power = getEnvironmentPowerController(environmentId)?.read()
      const refusal = power && runtimeHostPowerRefusal(power)
      if (refusal) {
        throw refusal
      }
      return commit?.()
    }
  }
}

export async function prepareRuntimeHostDial(environmentId: string): Promise<() => void> {
  const check = await prepareRuntimeHostHold(environmentId, 'transport')
  return () => assertRuntimeHostAdmitted(check())
}
