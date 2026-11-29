import { access } from 'node:fs/promises'
import type { DesktopPowerActionTrigger } from '../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import { getPreferredPairedRuntimeConnection } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  isRuntimeHostPowerHeld,
  type RuntimeHostPower
} from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import { getEnvironmentPowerStorePath } from '../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import {
  readEnvironmentPower,
  removeEnvironmentPower
} from '../../../../shared/remote-runtime/host-store/runtime-environment-power-store'
import {
  listEnvironments,
  resolveEnvironment
} from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { RECIPE_VM_PHONE_OPEN_HOLD_MS } from '../../../../shared/remote-runtime/recipe-vm-wake'
import { RemoteRuntimeClientError } from '../../../../shared/remote-runtime/remote-runtime-client-error'
import {
  isEnvironmentPowerEnabled,
  type EnvironmentPowerService,
  type EnvironmentPowerSource
} from '../../../runtime/hosts/server-power/environment-power-controller-registry'
import { getRuntimeEnvironmentRegistryRoot } from '../catalog/runtime-environment-registry-root'
import {
  isRuntimeEnvironmentManuallyDisconnected,
  runtimeEnvironmentManualDisconnectReason
} from '../connectivity/runtime-environment-manual-disconnect'
import {
  getRuntimeEnvironmentStatusOwner,
  holdRuntimeEnvironmentPowerConnections
} from '../connections/runtime-environment-request-connections'
import {
  createEnvironmentPowerEntry,
  publishEnvironmentPower,
  reconnect,
  type PowerEntry
} from './runtime-environment-power-entry'
import { watchIdleShutdownContact } from './runtime-environment-idle-lifecycle'

const entries = new Map<string, PowerEntry>()
const loads = new Map<string, Promise<void>>()
const disconnectedForPower = new Set<string>()

export function monitorDesktopIdleShutdowns(): () => void {
  return watchIdleShutdownContact(entries)
}

export function resetEnvironmentIdleShutdown(id: string): void {
  entries.get(id)?.idleShutdown?.reset()
}

function retireEntry(id: string): void {
  const entry = entries.get(id)
  if (!entry) {
    return
  }
  if (isRuntimeHostPowerHeld(entry.controller.read().phase)) {
    disconnectedForPower.add(id)
  }
  entries.delete(id)
  entry.idleShutdown?.setAvailable(null)
  entry.controller.dispose()
  publishEnvironmentPower(id, entry.pairingRevision, undefined)
}

export function invalidateEnvironmentPower(id: string): void {
  loads.delete(id)
  retireEntry(id)
}

export function reloadEnvironmentPower(id: string): Promise<void> {
  // Off means no controllers, polling or idle timers; saved records stay untouched on disk.
  if (!isEnvironmentPowerEnabled()) {
    retireEntry(id)
    return Promise.resolve()
  }
  const pending = loads.get(id)
  if (pending) {
    return pending
  }
  const root = getRuntimeEnvironmentRegistryRoot()
  const observed = entries.get(id)?.state.record
  const load: Promise<void> = readEnvironmentPower(root, id)
    .then(async (binding) => {
      if (loads.get(id) !== load) {
        return
      }
      if (!binding) {
        retireEntry(id)
        if (disconnectedForPower.delete(id)) {
          reconnect(id)
        }
        return
      }
      const environment = await resolveEnvironment(root, id)
      if (loads.get(id) !== load) {
        return
      }
      const old = entries.get(id)
      const { record } = binding
      // An in-flight marker write can finish while this read resolves the pairing.
      if (old && old.state.record !== observed && record.revision !== old.state.record.revision) {
        loads.delete(id)
        return reloadEnvironmentPower(id)
      }
      const key = getPreferredPairedRuntimeConnection(environment).hostPublicKeyB64
      const consent = record.pairingPublicKeyB64 === key ? binding.consent : 'required'
      if (environment.createdAt !== record.createdAt) {
        retireEntry(id)
        return
      }
      if (
        old &&
        old.state.record.revision === record.revision &&
        old.consent === consent &&
        old.pairingRevision === (environment.pairingRevision ?? environment.createdAt)
      ) {
        return
      }
      retireEntry(id)
      const entry: PowerEntry = createEnvironmentPowerEntry(
        record,
        consent,
        environment,
        () => entries.get(id) === entry,
        () => reloadEnvironmentPower(id)
      )
      entries.set(id, entry)
      await getRuntimeEnvironmentStatusOwner(root, id)
      if (entries.get(id) !== entry) {
        return
      }
      publishEnvironmentPower(id, entry.pairingRevision, entry.controller.read())
      if (
        disconnectedForPower.delete(id) &&
        !isRuntimeHostPowerHeld(entry.controller.read().phase)
      ) {
        reconnect(id)
      }
    })
    .catch((error: unknown) => {
      if (loads.get(id) === load) {
        retireEntry(id)
        if (disconnectedForPower.delete(id)) {
          reconnect(id)
        }
      }
      throw error
    })
    .finally(() => {
      if (loads.get(id) === load) {
        loads.delete(id)
      }
    })
  loads.set(id, load)
  return load
}

function requireEntry(id: string) {
  const entry = entries.get(id)
  if (!entry || entry.consent !== 'granted') {
    throw new RemoteRuntimeClientError(
      'invalid_argument',
      'Power management requires a trusted local configuration for this server.'
    )
  }
  return entry
}

export async function checkEnvironmentPower(
  id: string,
  trigger: DesktopPowerActionTrigger
): Promise<RuntimeHostPower> {
  await reloadEnvironmentPower(id)
  return requireEntry(id).controller.check(trigger)
}

export async function wakeEnvironmentPower(
  id: string,
  intent: 'open' | 'start',
  source: EnvironmentPowerSource | DesktopPowerActionTrigger | 'workspace-open',
  waitMs?: number,
  expectedPairingRevision?: number
) {
  await reloadEnvironmentPower(id)
  if (
    (intent === 'open' || source === 'workspace-open' || source === 'cli' || source === 'phone') &&
    isRuntimeEnvironmentManuallyDisconnected(id)
  ) {
    throw new RemoteRuntimeClientError(
      'runtime_manually_disconnected',
      runtimeEnvironmentManualDisconnectReason(id)
    )
  }
  if (intent === 'open' && !entries.has(id) && source !== 'phone') {
    return 'up' as const
  }
  const entry = requireEntry(id)
  if (expectedPairingRevision !== undefined && entry.pairingRevision !== expectedPairingRevision) {
    return 'slept' as const
  }
  if (source === 'phone' && !entry.state.record.phone.wake) {
    throw new RemoteRuntimeClientError('forbidden', 'Phone wake is not allowed for this server.')
  }
  entry.idleShutdown?.reset()
  const budget = source === 'phone' ? RECIPE_VM_PHONE_OPEN_HOLD_MS : 300_000
  return entry.controller.open(source, Math.min(waitMs ?? budget, budget), intent)
}

export function requireStopEntry(
  id: string,
  source: EnvironmentPowerSource | DesktopPowerActionTrigger
) {
  const entry = requireEntry(id)
  if (source === 'phone' && !entry.state.record.phone.stop) {
    throw new RemoteRuntimeClientError('forbidden', 'Phone stop is not allowed for this server.')
  }
  return entry
}

export async function stopEnvironmentPower(
  id: string,
  source: EnvironmentPowerSource | DesktopPowerActionTrigger,
  waitMs?: number
): Promise<RuntimeHostPower> {
  await reloadEnvironmentPower(id)
  const entry = requireStopEntry(id, source)
  const wait =
    source === 'phone'
      ? Math.min(waitMs ?? RECIPE_VM_PHONE_OPEN_HOLD_MS, RECIPE_VM_PHONE_OPEN_HOLD_MS)
      : waitMs
  return entry.controller.stop(source, wait)
}

export function getEnvironmentPowerLocalDetail(id: string): string | undefined {
  return entries.get(id)?.state.detail
}

export const desktopEnvironmentPowerService: Omit<EnvironmentPowerService, 'inspectStop'> = {
  controller: (id) => entries.get(id)?.controller,
  phone: (id, listedPairing) => {
    const entry = entries.get(id)
    if (!entry || entry.consent !== 'granted') {
      return undefined
    }
    const { record } = entry.state
    if (
      listedPairing &&
      (entry.pairingRevision !== listedPairing.pairingRevision ||
        record.createdAt !== listedPairing.createdAt ||
        record.pairingPublicKeyB64 !== listedPairing.pairingPublicKeyB64)
    ) {
      return undefined
    }
    return record.phone
  },
  wake: wakeEnvironmentPower,
  stop: stopEnvironmentPower,
  check: async (id, source) => {
    await reloadEnvironmentPower(id)
    return entries.get(id)?.controller.check(source) ?? null
  }
}

export async function loadEnvironmentPowerHolds(): Promise<void> {
  const root = getRuntimeEnvironmentRegistryRoot()
  try {
    await access(getEnvironmentPowerStorePath(root))
  } catch {
    return
  }
  await Promise.all(
    (await listEnvironments(root)).map(({ id }) => reloadEnvironmentPower(id).catch(() => {}))
  )
}

export async function checkPersistedEnvironmentPower(id: string): Promise<void> {
  const entry = entries.get(id)
  if (entry?.consent === 'granted' && entry.state.record.confirmedOffAt !== undefined) {
    const power = await entry.controller.check('polling')
    if (entries.get(id) === entry && power.phase === 'off') {
      holdRuntimeEnvironmentPowerConnections(id)
    }
  }
}

export async function reconcileEnvironmentPower(known: Set<string> | null): Promise<void> {
  await Promise.all(
    [...entries].map(async ([id, entry]) => {
      if (known === null || known.has(id)) {
        await reloadEnvironmentPower(id).catch(() => {})
      } else {
        invalidateEnvironmentPower(id)
        disconnectedForPower.delete(id)
        await removeEnvironmentPower(getRuntimeEnvironmentRegistryRoot(), {
          environmentId: id,
          createdAt: entry.state.record.createdAt
        }).catch(() => {})
      }
    })
  )
}

export function disposeEnvironmentPower(): void {
  loads.clear()
  for (const id of entries.keys()) {
    invalidateEnvironmentPower(id)
  }
  disconnectedForPower.clear()
}
