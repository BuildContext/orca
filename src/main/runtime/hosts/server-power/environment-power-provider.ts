import type {
  RuntimeHostPower,
  RuntimeHostPowerPhase
} from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import type {
  ServerPowerFailure,
  ServerPowerResult,
  ServerPowerSource,
  ServerPowerStatus,
  ServerPowerOperation
} from './server-power-source'

export type EnvironmentPowerPorts = {
  source: ServerPowerSource
  probe: (signal: AbortSignal) => Promise<boolean>
  ready: () => boolean
  persistOff: (at: number | null) => Promise<void>
  publish: (power: RuntimeHostPower) => void
  held: () => void
  reconnect: () => void
}

export type ProviderVerdict =
  | { ok: true; status: Exclude<RuntimeHostPowerPhase, 'waiting-for-server'> }
  | { ok: false; reason: ServerPowerFailure }

type CommandResult = ServerPowerResult<ServerPowerOperation>

const phaseForStatus = {
  running: 'on',
  suspended: 'off',
  resuming: 'starting',
  suspending: 'stopping',
  unknown: 'unknown'
} as const satisfies Record<ServerPowerStatus, RuntimeHostPowerPhase>

export class EnvironmentPowerProvider {
  private observation?: { signal: AbortSignal; promise: Promise<ProviderVerdict> }
  private cached?: { status: Extract<ProviderVerdict, { ok: true }>['status']; at: number }
  private starting?: Promise<CommandResult>

  constructor(
    private readonly source: ServerPowerSource,
    private readonly revokeConfirmedOff: () => void
  ) {}

  private async run(operation: ServerPowerOperation, signal: AbortSignal): Promise<CommandResult> {
    signal.throwIfAborted()
    try {
      return await this.source.run(operation, signal)
    } catch {
      return { ok: false, reason: 'exit' }
    }
  }

  async status(signal: AbortSignal, allowCached = false): Promise<ProviderVerdict> {
    if (signal.aborted) {
      return { ok: false, reason: 'exit' }
    }
    if (this.observation) {
      const pending = this.observation
      if (pending.signal === signal) {
        return pending.promise
      }
      // Never adopt a result from before a Start or Stop, nor overlap the two provider queries.
      await pending.promise
      return this.status(signal, allowCached)
    }
    if (allowCached && this.cached && Date.now() - this.cached.at <= 10_000) {
      return { ok: true, status: this.cached.status }
    }
    const promise = this.observe(signal)
    this.observation = { signal, promise }
    try {
      return await promise
    } finally {
      this.observation = undefined
    }
  }

  async statusAfterAction(signal: AbortSignal): Promise<ProviderVerdict> {
    // A check launched while the command was still running cannot reconcile its outcome.
    await this.observation?.promise
    return this.status(signal)
  }

  private async observe(signal: AbortSignal): Promise<ProviderVerdict> {
    const result = await this.run('status', signal)
    if (!result.ok) {
      return { ok: false, reason: result.reason }
    }
    if (!result.status) {
      return { ok: false, reason: 'output' }
    }
    const status = phaseForStatus[result.status]
    if (!signal.aborted) {
      this.cached = { status, at: Date.now() }
      if (status !== 'off' && status !== 'unknown') {
        this.revokeConfirmedOff()
      }
    }
    return { ok: true, status }
  }

  async start(signal: AbortSignal): Promise<CommandResult> {
    if (this.starting) {
      return this.starting
    }
    this.cached = undefined
    const process = this.run('start', signal)
    this.starting = process
    try {
      return await process
    } finally {
      this.starting = undefined
    }
  }

  async stop(signal: AbortSignal): Promise<CommandResult> {
    // Aborting a waiter does not undo the provider's start. Stop must be submitted last.
    await this.starting
    this.cached = undefined
    return this.run('stop', signal)
  }
}
