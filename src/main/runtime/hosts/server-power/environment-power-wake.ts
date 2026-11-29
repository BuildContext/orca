import type { RuntimeHostPowerPhase } from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import { RemoteRuntimeClientError } from '../../../../shared/remote-runtime/remote-runtime-client-error'
import { RUNTIME_ENVIRONMENT_WAKE_FAILED_ERROR_CODE } from '../../../../shared/remote-runtime/recipe-vm-wake'
import { pollEnvironmentPower } from './environment-power-polling'
import type { EnvironmentPowerProvider, EnvironmentPowerPorts } from './environment-power-provider'
import type { PowerFailure } from './environment-power-shutdown'
import type { ServerPowerRequest } from './server-power-source'

export class EnvironmentPowerWake {
  readonly completion = Promise.withResolvers<void>()
  private probing = false

  constructor(
    private readonly request: ServerPowerRequest,
    private readonly provider: EnvironmentPowerProvider,
    private readonly ports: EnvironmentPowerPorts,
    private readonly contacted: () => boolean,
    private readonly waiting: () => void,
    private readonly finish: (phase: RuntimeHostPowerPhase, failure?: PowerFailure) => void
  ) {}

  async prepare(previous: RuntimeHostPowerPhase, known?: 'on' | 'starting'): Promise<void> {
    if (known || this.contacted()) {
      return this.waitForServer()
    }
    const verdict = await this.provider.status(this.request, true)
    if (this.request.signal.aborted || this.probing) {
      return
    }
    if (!verdict.ok) {
      this.fail(previous, { stage: 'status', reason: verdict.reason })
      return
    }
    if (verdict.status === 'stopping' || verdict.status === 'unknown') {
      this.fail(verdict.status === 'stopping' ? 'stopping' : previous, {
        stage: 'status',
        reason: 'unreachable'
      })
      return
    }
    if (verdict.status === 'off' && !this.contacted()) {
      const result = await this.provider.start(this.request)
      if (this.request.signal.aborted || this.probing) {
        return
      }
      if (!result.ok) {
        const after = await this.provider.statusAfterAction(this.request)
        if (this.request.signal.aborted || this.probing) {
          return
        }
        if (!after.ok || (after.status !== 'on' && after.status !== 'starting')) {
          const phase = this.contacted() ? 'on' : after.ok ? after.status : 'unknown'
          this.fail(phase, { stage: 'start', reason: result.reason })
          return
        }
      }
    }
    return this.waitForServer()
  }

  async waitForServer(): Promise<void> {
    if (this.request.signal.aborted || this.probing) {
      return
    }
    this.probing = true
    this.waiting()
    const reached = await pollEnvironmentPower(
      this.request.signal,
      300_000,
      (elapsed) => (elapsed < 60_000 ? 3_000 : 5_000),
      (signal) => this.ports.probe(signal).catch(() => false)
    )
    if (this.request.signal.aborted) {
      return
    }
    if (reached) {
      this.finish('on')
      this.completion.resolve()
      return
    }
    const after = await this.provider.statusAfterAction(this.request)
    if (!this.request.signal.aborted) {
      const last =
        after.ok && (after.status === 'on' || after.status === 'off') ? after.status : 'unknown'
      const phase = this.contacted() ? 'on' : last
      this.fail(phase, {
        stage: 'readiness',
        reason: phase === 'off' ? 'still-off' : 'unreachable'
      })
    }
  }

  cancel(): void {
    this.completion.reject(
      new RemoteRuntimeClientError(
        RUNTIME_ENVIRONMENT_WAKE_FAILED_ERROR_CODE,
        'The server wake was superseded.'
      )
    )
  }

  fail(phase: RuntimeHostPowerPhase, failure: PowerFailure): void {
    this.finish(phase, failure)
    this.completion.reject(
      new RemoteRuntimeClientError(
        RUNTIME_ENVIRONMENT_WAKE_FAILED_ERROR_CODE,
        'The paired server could not be confirmed ready.'
      )
    )
  }
}
