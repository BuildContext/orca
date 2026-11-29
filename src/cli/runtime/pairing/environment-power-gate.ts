import {
  ENVIRONMENT_POWER_ACTION_TIMEOUT_MS,
  ENVIRONMENT_POWER_STOP_CONFIRM_MS,
  type EnvironmentPowerStopReceipt,
  ENVIRONMENT_POWER_STATUS_METHOD,
  ENVIRONMENT_POWER_STOP_METHOD,
  ENVIRONMENT_POWER_WAKE_METHOD,
  runtimeHostPowerRefusal,
  type EnvironmentPowerOpening
} from '../../../shared/remote-runtime/environment-power/environment-power-contract'
import type { KnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { RuntimeHostPower } from '../../../shared/remote-runtime/host-status/runtime-host-power'
import { readEnvironmentPower } from '../../../shared/remote-runtime/host-store/runtime-environment-power-store'
import type { RuntimeClient } from '../client'
import { RuntimeClientError } from '../connection/types'
import { resolveEnvironment } from './environments'

const WAKE_TIMEOUT_MS = 300_000

type Opening = { opening: EnvironmentPowerOpening }
type Snapshot = { power: RuntimeHostPower | null }

/** Unreadable profile state falls through: the owning desktop's RPC gate still refuses when off. */
async function serverHoldEnabled(root: string): Promise<boolean> {
  try {
    const { join } = await import('node:path')
    const { DEFAULT_LOCAL_ORCA_PROFILE_ID } =
      await import('../../../shared/orca-profiles/orca-profiles.js')
    const { getActiveProfileStateLocation } =
      await import('../../profiles/profile-state-location.js')
    const { readAgentHookSettingsFromProfileState } =
      await import('../../../main/persistence/profile-state/offline-access/profile-state-offline-settings.js')
    const location = getActiveProfileStateLocation() ?? {
      dataFile: join(root, 'orca-data.json'),
      databaseFile: join(root, 'profile-state.db'),
      profileId: DEFAULT_LOCAL_ORCA_PROFILE_ID
    }
    return readAgentHookSettingsFromProfileState(location).experimentalServerHold === true
  } catch {
    return true
  }
}

async function desktopPower(
  userDataPath: string,
  environment: string,
  action: 'open' | 'start' | 'stop' | 'status',
  options: { check?: boolean; acknowledgeAllWorkspaces?: true } = {}
): Promise<Opening | Snapshot | EnvironmentPowerStopReceipt> {
  // Explicit nulls select the owning desktop, not the CLI's inherited remote pairing.
  const { RuntimeClient } = await import('../client.js')
  const desktop = new RuntimeClient(userDataPath, undefined, null, null)
  if (action === 'status') {
    return (
      await desktop.call<Snapshot>(
        ENVIRONMENT_POWER_STATUS_METHOD,
        { environment, check: options.check },
        { timeoutMs: options.check ? 35_000 : 10_000 }
      )
    ).result
  }
  if (action === 'stop') {
    return (
      await desktop.call<EnvironmentPowerStopReceipt>(
        ENVIRONMENT_POWER_STOP_METHOD,
        { environment, acknowledgeAllWorkspaces: options.acknowledgeAllWorkspaces },
        {
          timeoutMs:
            2 * ENVIRONMENT_POWER_ACTION_TIMEOUT_MS + ENVIRONMENT_POWER_STOP_CONFIRM_MS + 60_000
        }
      )
    ).result
  }
  const { result } = await desktop.call<Opening>(
    ENVIRONMENT_POWER_WAKE_METHOD,
    { environment, intent: action, waitMs: WAKE_TIMEOUT_MS - 1_000 },
    { timeoutMs: WAKE_TIMEOUT_MS }
  )
  switch (result.opening) {
    case 'up':
      return result
    case 'slept':
      throw new RuntimeClientError(
        'runtime_environment_asleep',
        'The server is powered off or shutting down.'
      )
    case 'waking':
      throw new RuntimeClientError(
        'runtime_environment_waking',
        'The server is still starting. Try again when it is ready.'
      )
    case 'wake-failed':
      throw new RuntimeClientError(
        'runtime_environment_wake_failed',
        'The desktop could not confirm the paired server was ready. Check its power status.'
      )
  }
}

export async function callDesktopEnvironmentPower(
  root: string,
  selector: string,
  action: 'status' | 'start' | 'stop',
  options: { check?: boolean; acknowledgeAllWorkspaces?: true }
): Promise<Opening | Snapshot | EnvironmentPowerStopReceipt> {
  if (!(await serverHoldEnabled(root))) {
    throw new RuntimeClientError(
      'incompatible_runtime',
      'Server hold is off. Turn on Server hold in Settings → Advanced → Experimental on the owning desktop.'
    )
  }
  const environment = await resolveEnvironment(root, selector)
  return desktopPower(root, environment.id, action, options)
}

export async function prepareWorkspacePowerOpen(client: RuntimeClient): Promise<void> {
  if (!client.environmentSelector || !(await serverHoldEnabled(client.userDataPath))) {
    return
  }
  const connection = await client.resolveRemote()
  if (connection) {
    const environment = await resolveEnvironment(client.userDataPath, client.environmentSelector)
    await prepareEnvironmentPowerCall(
      client.userDataPath,
      environment,
      connection.hostPublicKeyB64,
      'open'
    )
  }
}

export async function prepareEnvironmentPowerCall(
  root: string,
  environment: KnownRuntimeEnvironment,
  publicKey: string,
  intent: 'open' | 'status' = 'status'
): Promise<void> {
  if (!(await serverHoldEnabled(root))) {
    return
  }
  const binding = await readEnvironmentPower(root, environment.id).catch(() => null)
  if (
    binding?.consent !== 'granted' ||
    binding.record.createdAt !== environment.createdAt ||
    binding.record.pairingPublicKeyB64 !== publicKey
  ) {
    return
  }
  try {
    const result = await desktopPower(root, environment.id, intent)
    if ('opening' in result) {
      return
    }
    if ('power' in result && result.power) {
      const held = runtimeHostPowerRefusal(result.power)
      if (held) {
        throw new RuntimeClientError(held.code, held.message)
      }
      return
    }
  } catch (error) {
    if (
      !(error instanceof RuntimeClientError) ||
      ![
        'runtime_unavailable',
        'runtime_timeout',
        'method_not_found',
        'incompatible_runtime'
      ].includes(error.code)
    ) {
      throw error
    }
  }
  if (binding.record.confirmedOffAt !== undefined) {
    throw new RuntimeClientError(
      'runtime_environment_asleep',
      `The server for "${environment.name}" is powered off. Open its owning desktop to start it.`
    )
  }
}
