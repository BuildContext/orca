import { powerMonitor } from 'electron'
import type { RuntimeHostStatusSnapshot } from '../../../../shared/remote-runtime/host-status/runtime-host-status'
import { getOwnedRuntimeEnvironmentStatusOwner } from '../connections/runtime-environment-request-connections'
import { isRuntimeEnvironmentManuallyDisconnected } from '../connectivity/runtime-environment-manual-disconnect'
import { onRuntimeEnvironmentStatusPublished } from '../status/runtime-environment-status-owner'
import type { PowerEntry } from './runtime-environment-power-entry'

export function watchIdleShutdownContact(entries: ReadonlyMap<string, PowerEntry>): () => void {
  let suspended = false
  const sync = (snapshot: RuntimeHostStatusSnapshot) => {
    const entry = entries.get(snapshot.environmentId)
    if (!entry?.idleShutdown || entry.pairingRevision !== snapshot.pairingRevision) {
      return
    }
    const power = entry.controller.read()
    const available =
      !suspended &&
      !snapshot.retired &&
      snapshot.verification === 'verified' &&
      snapshot.transport === 'ready' &&
      power.phase === 'on' &&
      !power.failure &&
      !isRuntimeEnvironmentManuallyDisconnected(snapshot.environmentId)
    entry.idleShutdown.setAvailable(
      available ? (snapshot.status?.runtimeId ?? null) : null,
      power.phase === 'off'
    )
  }
  const pause = () => {
    suspended = true
    for (const entry of entries.values()) {
      entry.idleShutdown?.setAvailable(null)
    }
  }
  const resume = () => {
    pause()
    suspended = false
    for (const [id, entry] of entries) {
      const snapshot = entry.idleShutdown && getOwnedRuntimeEnvironmentStatusOwner(id)?.read()
      if (snapshot) {
        sync(snapshot)
      }
    }
  }
  const stop = onRuntimeEnvironmentStatusPublished(sync)
  powerMonitor.on('suspend', pause)
  powerMonitor.on('resume', resume)
  resume()
  return () => {
    powerMonitor.off('suspend', pause)
    powerMonitor.off('resume', resume)
    stop()
    pause()
  }
}
