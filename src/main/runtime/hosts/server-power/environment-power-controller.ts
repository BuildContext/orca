import { runtimeHostPowerRefusal } from '../../../../shared/remote-runtime/environment-power/environment-power-contract'
import type { EnvironmentPowerRecord } from '../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import {
  isRuntimeHostPowerHeld,
  type RuntimeHostPower,
  type RuntimeHostPowerPhase
} from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import {
  holdOpenUntilUp,
  WorkspaceSleepRequests,
  type RecipeVmOpening
} from '../../workspaces/sleep/recipe-vm-operations'
import { EnvironmentPowerConfirmation } from './environment-power-confirmation'
import { EnvironmentPowerCheckSchedule } from './environment-power-polling'
import {
  EnvironmentPowerProvider,
  type EnvironmentPowerPorts,
  type ProviderVerdict
} from './environment-power-provider'
import {
  confirmEnvironmentPowerStop,
  waitForPowerStopReceipt,
  type PowerFailure
} from './environment-power-shutdown'
import { initialPowerSnapshot, observedPowerSnapshot } from './environment-power-snapshot'
import { EnvironmentPowerWake } from './environment-power-wake'
import type { ServerPowerTrigger } from './server-power-source'

export type { EnvironmentPowerPorts } from './environment-power-provider'

export class EnvironmentPowerController {
  private power: RuntimeHostPower
  private generation = new AbortController()
  private readonly id: string
  private readonly provider: EnvironmentPowerProvider
  private readonly confirmation: EnvironmentPowerConfirmation
  private readonly checks = new EnvironmentPowerCheckSchedule(() => this.check('polling'))
  private readonly sleepRequests = new WorkspaceSleepRequests()
  private wake?: EnvironmentPowerWake
  private stopping?: Promise<RuntimeHostPower>

  constructor(
    record: EnvironmentPowerRecord,
    consent: RuntimeHostPower['consent'],
    private readonly ports: EnvironmentPowerPorts
  ) {
    this.id = record.environmentId
    this.power = initialPowerSnapshot(record, consent)
    this.confirmation = new EnvironmentPowerConfirmation(this.power.phase === 'off', (at) =>
      ports.persistOff(at)
    )
    this.provider = new EnvironmentPowerProvider(ports.source, () => this.confirmation.set(null))
    this.checks.setPhase(this.power.phase)
  }

  read(): RuntimeHostPower {
    return this.power
  }

  publishIdleDeadline(idleShutdownAt: number | null): void {
    this.power = { ...this.power, idleShutdownAt }
    this.ports.publish(this.power)
  }

  async confirmOnForShutdown(signal: AbortSignal): Promise<boolean> {
    const verdict = await this.provider.status({ signal, trigger: 'auto-shutdown' })
    if (signal.aborted || this.power.phase !== 'on') {
      return false
    }
    this.observe(verdict, 'auto-shutdown')
    return verdict.ok && verdict.status === 'on'
  }

  async check(trigger: ServerPowerTrigger): Promise<RuntimeHostPower> {
    const { signal } = this.generation
    if (signal.aborted || this.power.consent !== 'granted') {
      return this.power
    }
    const verdict = await this.provider.status({ signal, trigger })
    if (!signal.aborted && !this.stopping) {
      if (!this.wake) {
        this.observe(verdict, trigger)
      } else if (verdict.ok && (verdict.status === 'on' || verdict.status === 'starting')) {
        this.watchWake(this.wake, this.wake.waitForServer(), signal)
      }
    }
    await this.confirmation.settled()
    return this.power
  }

  async open(
    trigger: ServerPowerTrigger,
    waitMs: number,
    intent: 'open' | 'start' = 'open'
  ): Promise<RecipeVmOpening> {
    if (intent === 'open' && !isRuntimeHostPowerHeld(this.power.phase)) {
      return 'up'
    }
    if (this.generation.signal.aborted || this.power.phase === 'stopping') {
      return 'slept'
    }
    const sleep = this.sleepRequests.next(this.id)
    try {
      const checked =
        intent === 'open' && !this.wake && !this.power.autoWakeOnOpen
          ? this.openWithoutStart(trigger)
          : null
      const result = await holdOpenUntilUp(
        checked ?? this.ensureStarted(trigger),
        sleep.requested,
        waitMs
      )
      return result === 'up' && checked && !(await checked) ? 'slept' : result
    } finally {
      sleep.stop()
    }
  }

  private async openWithoutStart(trigger: ServerPowerTrigger): Promise<boolean> {
    const { signal } = this.generation
    const verdict = await this.provider.status({ signal, trigger })
    if (signal.aborted) {
      if (this.wake) {
        await this.wake.completion.promise
        return true
      }
      return this.power.phase === 'on'
    }
    if (verdict.ok && (verdict.status === 'on' || verdict.status === 'starting')) {
      await this.beginWake(trigger, verdict.status)
      return true
    }
    this.observe(verdict, trigger)
    return this.power.phase === 'on'
  }

  ensureStarted(trigger: ServerPowerTrigger): Promise<void> {
    if (this.power.consent !== 'granted' || this.generation.signal.aborted) {
      return Promise.reject(new Error('Server power commands are not armed.'))
    }
    if (this.power.phase === 'stopping') {
      return Promise.reject(runtimeHostPowerRefusal(this.power))
    }
    return this.wake?.completion.promise ?? this.beginWake(trigger)
  }

  private beginWake(trigger: ServerPowerTrigger, known?: 'on' | 'starting'): Promise<void> {
    const previous = this.power.phase
    const signal = this.advance()
    if (this.ports.ready()) {
      this.checks.contact(true)
    }
    const wake = new EnvironmentPowerWake(
      { signal, trigger },
      this.provider,
      this.ports,
      () => this.contacted(),
      () => this.set('waiting-for-server'),
      (phase, failure) => {
        this.wake = undefined
        this.advance()
        if (phase === 'stopping') {
          void this.shutdown(false, trigger).catch(() => {})
        } else {
          if (phase === 'on' && !failure) {
            this.checks.contact(true)
          }
          this.set(phase, failure)
        }
      }
    )
    this.wake = wake
    this.set('starting')
    this.watchWake(wake, wake.prepare(previous, known), signal)
    return wake.completion.promise
  }

  private watchWake(wake: EnvironmentPowerWake, work: Promise<void>, signal: AbortSignal): void {
    void work.catch(() => {
      if (!signal.aborted) {
        wake.fail('unknown', { stage: 'readiness', reason: 'unreachable' })
      }
    })
  }

  stop(trigger: ServerPowerTrigger, waitMs?: number): Promise<RuntimeHostPower> {
    if (this.power.consent !== 'granted' || this.generation.signal.aborted) {
      return Promise.reject(new Error('Server power commands are not armed.'))
    }
    // shutdown accepts synchronously; this timer bounds only the caller, never the operation.
    const completion = this.stopping ?? this.shutdown(true, trigger)
    return waitForPowerStopReceipt(completion, waitMs, () => this.power)
  }

  private shutdown(issueCommand: boolean, trigger: ServerPowerTrigger): Promise<RuntimeHostPower> {
    const signal = this.advance()
    this.sleepRequests.noteRequested(this.id)
    this.wake?.cancel()
    this.wake = undefined
    if (this.ports.ready()) {
      this.checks.contact(true)
    }
    const stopping = Promise.resolve().then(async () => {
      const outcome = await confirmEnvironmentPowerStop(
        this.provider,
        { signal, trigger },
        issueCommand,
        () => this.contacted()
      ).catch((error: unknown) => {
        if (!signal.aborted) {
          this.stopping = undefined
          this.set('unknown', { stage: 'stop', reason: 'unreachable' })
          throw error
        }
        return null
      })
      if (outcome && !signal.aborted) {
        this.stopping = undefined
        this.advance()
        this.set(outcome.phase, outcome.failure)
        await this.confirmation.settled()
      }
      return this.power
    })
    this.stopping = stopping
    this.set('stopping')
    return stopping
  }

  contact(reached: boolean): void {
    if (this.generation.signal.aborted || this.power.consent !== 'granted') {
      return
    }
    this.checks.contact(reached)
    if (!reached) {
      return
    }
    this.confirmation.set(null)
    if (this.stopping) {
      return
    }
    if (this.wake) {
      // Ordinary paired traffic contradicts an off verdict; only this wake's status.get releases it.
      this.watchWake(this.wake, this.wake.waitForServer(), this.generation.signal)
    } else if (this.power.phase !== 'on' || this.power.failure) {
      this.set('on')
    }
  }

  dispose(): void {
    this.generation.abort()
    this.sleepRequests.noteRequested(this.id)
    this.wake?.cancel()
    this.wake = undefined
    this.checks.dispose()
    this.confirmation.dispose()
  }

  private advance(): AbortSignal {
    this.generation.abort()
    this.generation = new AbortController()
    return this.generation.signal
  }

  private contacted(): boolean {
    return this.ports.ready() || this.checks.recentlyReached()
  }

  private observe(verdict: ProviderVerdict, trigger: ServerPowerTrigger): void {
    if (!verdict.ok) {
      this.set(this.power.phase, { stage: 'status', reason: verdict.reason })
      return
    }
    switch (verdict.status) {
      case 'off':
        if (this.contacted()) {
          this.set(this.power.phase === 'off' ? 'on' : this.power.phase, {
            stage: 'status',
            reason: 'contradicted'
          })
        } else {
          this.set('off')
        }
        break
      case 'on':
        this.set('on')
        break
      case 'starting':
        void this.beginWake(trigger, 'starting').catch(() => {})
        break
      case 'stopping':
        void this.shutdown(false, trigger).catch(() => {})
        break
      case 'unknown':
        this.set(this.power.phase === 'off' ? 'off' : 'unknown')
        break
    }
  }

  private set(phase: RuntimeHostPowerPhase, failure?: PowerFailure): void {
    const previous = this.power.phase
    const now = Date.now()
    this.power = observedPowerSnapshot(this.power, phase, now, failure)
    if (phase === 'on' || phase === 'off') {
      this.confirmation.set(phase === 'off' ? now : null)
    }
    this.checks.setPhase(phase)
    this.ports.publish(this.power)
    if (this.power.phase !== phase || previous === phase) {
      return
    }
    if (isRuntimeHostPowerHeld(phase)) {
      // A previously admitted transport can finish opening while shutdown is being confirmed.
      if (phase === 'off' || !isRuntimeHostPowerHeld(previous)) {
        this.ports.held()
      }
    } else if (isRuntimeHostPowerHeld(previous)) {
      this.ports.reconnect()
    }
  }
}
