import type { RuntimeHostPower } from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import { notifyEnvironmentPowerChanged } from '../../../runtime/hosts/server-power/environment-power-controller-registry'
import type { ServerPowerOperation } from '../../../runtime/hosts/server-power/server-power-source'
import {
  getPreferredPairedRuntimeConnection,
  type KnownRuntimeEnvironment
} from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { EnvironmentPowerRecord } from '../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import { setEnvironmentPowerConfirmedOff } from '../../../../shared/remote-runtime/host-store/runtime-environment-power-store'
import {
  runEnvironmentPowerCommand,
  type EnvironmentPowerCommandResult
} from '../../../runtime/hosts/server-power/environment-power-command-runner'
import { EnvironmentPowerController } from '../../../runtime/hosts/server-power/environment-power-controller'
import { getRuntimeEnvironmentRegistryRoot } from '../catalog/runtime-environment-registry-root'
import { isRuntimeEnvironmentManuallyDisconnected } from '../connectivity/runtime-environment-manual-disconnect'
import {
  getOwnedRuntimeEnvironmentStatusOwner,
  getRemoteRuntimeSharedControlDiagnostics,
  holdRuntimeEnvironmentPowerConnections
} from '../connections/runtime-environment-request-connections'
import { reestablishWokenServer } from '../connections/paired-server-recovery'
import { probeEnvironmentPowerReadiness } from './runtime-environment-power-readiness-probe'
import { ServerIdleShutdown } from '../../../runtime/hosts/server-power/server-idle-shutdown'
import { readEnvironmentIdleInputs } from './runtime-environment-idle-inputs'

export type PowerEntry = {
  state: { record: EnvironmentPowerRecord; detail?: string }
  controller: EnvironmentPowerController
  idleShutdown?: ServerIdleShutdown
  consent: 'granted' | 'required'
  pairingRevision: number
}
const starts = new Map<string, Promise<EnvironmentPowerCommandResult<ServerPowerOperation>>>()

/** Prefer the sequenced status publication. A detached owner or an already-seeded snapshot
 * cannot publish this edge; the relay still needs to reconsider the binding and its grants. */
export function publishEnvironmentPower(
  id: string,
  pairingRevision: number,
  power: RuntimeHostPower | undefined
): void {
  const owner = getOwnedRuntimeEnvironmentStatusOwner(id)
  const snapshot = owner?.read()
  if (owner && snapshot?.pairingRevision === pairingRevision && snapshot.power !== power) {
    owner.setPower(power)
  } else {
    notifyEnvironmentPowerChanged()
  }
}

export function reconnect(id: string): void {
  reestablishWokenServer(
    getRuntimeEnvironmentRegistryRoot(),
    id,
    () => !isRuntimeEnvironmentManuallyDisconnected(id)
  )
}

export function createEnvironmentPowerEntry(
  record: EnvironmentPowerRecord,
  consent: PowerEntry['consent'],
  environment: KnownRuntimeEnvironment,
  current: () => boolean,
  reload: () => Promise<void>
): PowerEntry {
  const id = record.environmentId
  const state: PowerEntry['state'] = { record }
  const pairingRevision = environment.pairingRevision ?? environment.createdAt
  const connection = getPreferredPairedRuntimeConnection(environment)
  const verify = async (signal: AbortSignal) => {
    signal.throwIfAborted()
    await reload()
    signal.throwIfAborted()
    if (!current() || consent !== 'granted') {
      throw new Error('The server power configuration changed.')
    }
  }
  const controller = new EnvironmentPowerController(record, consent, {
    source: {
      run: async (op, { signal, trigger }) => {
        if (op === 'stop') {
          await starts.get(id)
        }
        await verify(signal)
        if (op === 'start') {
          const running = starts.get(id)
          if (running) {
            return running
          }
        }
        const result = runEnvironmentPowerCommand(op, record.commands[op], record.passEnv, {
          trigger,
          includeLocalStderr: true
        })
        if (op === 'start') {
          starts.set(id, result)
        }
        try {
          const answer = await result
          if (current() && !signal.aborted) {
            state.detail = answer.localStderrTail
          }
          return answer
        } finally {
          if (starts.get(id) === result) {
            starts.delete(id)
          }
        }
      }
    },
    probe: async (signal) => {
      await verify(signal)
      return probeEnvironmentPowerReadiness(connection, signal)
    },
    ready: () => getRemoteRuntimeSharedControlDiagnostics(id)?.state === 'ready',
    publish: (power) => {
      if (current()) {
        publishEnvironmentPower(id, pairingRevision, power)
      }
    },
    persistOff: async (at) => {
      if (!current()) {
        return
      }
      const next = await setEnvironmentPowerConfirmedOff(getRuntimeEnvironmentRegistryRoot(), {
        environmentId: id,
        createdAt: record.createdAt,
        pairingPublicKeyB64: record.pairingPublicKeyB64,
        expectedRevision: state.record.revision,
        confirmedOffAt: at
      })
      state.record = next
    },
    reconnect: () => {
      if (current()) {
        reconnect(id)
      }
    },
    held: () => {
      if (current()) {
        holdRuntimeEnvironmentPowerConnections(id)
      }
    }
  })
  const idleShutdown =
    consent === 'granted' && record.idleShutdownMinutes
      ? new ServerIdleShutdown(record.idleShutdownMinutes * 60_000, {
          idleInputs: async (runtimeId, signal) => {
            const inputs = await readEnvironmentIdleInputs(id, pairingRevision, runtimeId, signal)
            await verify(signal)
            return isRuntimeEnvironmentManuallyDisconnected(id) ? null : inputs
          },
          confirmOn: (signal) => controller.confirmOnForShutdown(signal),
          stop: () => controller.stop('auto-shutdown'),
          publish: (at) => controller.publishIdleDeadline(at)
        })
      : undefined
  return { state, controller, consent, pairingRevision, idleShutdown }
}
