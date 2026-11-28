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
  return asleep ? RECIPE_VM_HOLD : null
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

export async function prepareRuntimeHostDial(environmentId: string): Promise<() => void> {
  const check = await prepareRuntimeHostHold(environmentId, 'transport')
  return () => assertRuntimeHostAdmitted(check())
}
