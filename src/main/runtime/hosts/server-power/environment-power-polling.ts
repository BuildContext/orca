import { setTimeout as delay } from 'node:timers/promises'
import {
  isRuntimeHostPowerHeld,
  type RuntimeHostPowerPhase
} from '../../../../shared/remote-runtime/host-status/runtime-host-power'

export async function pollEnvironmentPower(
  signal: AbortSignal,
  windowMs: number,
  interval: (elapsedMs: number) => number,
  observe: (signal: AbortSignal) => Promise<boolean>
): Promise<boolean> {
  const deadline = new AbortController()
  const bounded = AbortSignal.any([signal, deadline.signal])
  const expired = Promise.withResolvers<false>()
  const expire = (): void => expired.resolve(false)
  bounded.addEventListener('abort', expire, { once: true })
  const start = Date.now()
  const timer = setTimeout(() => deadline.abort(), windowMs)
  try {
    while (!bounded.aborted && Date.now() - start < windowMs) {
      if (await Promise.race([observe(bounded), expired.promise])) {
        return !bounded.aborted
      }
      const elapsed = Date.now() - start
      if (bounded.aborted || elapsed >= windowMs) {
        break
      }
      await delay(Math.min(interval(elapsed), windowMs - elapsed), undefined, { signal: bounded })
    }
    return false
  } catch (error) {
    if (!bounded.aborted) {
      throw error
    }
    return false
  } finally {
    clearTimeout(timer)
    bounded.removeEventListener('abort', expire)
    deadline.abort()
  }
}

/** Provider checks follow contact evidence, never the frequency of status-owner reads. */
const CONTACT_BACKOFF_MS = [0, 30_000, 120_000, 300_000]

export class EnvironmentPowerCheckSchedule {
  private lost = false
  private attempt = 0
  private lastContact = -Infinity
  private timer?: NodeJS.Timeout
  private phase: RuntimeHostPowerPhase = 'unknown'
  private active = true

  constructor(private readonly check: () => Promise<unknown>) {}

  recentlyReached(): boolean {
    return Date.now() - this.lastContact < 30_000
  }

  contact(reached: boolean): void {
    if (reached) {
      this.lastContact = Date.now()
      this.lost = false
      this.attempt = 0
      this.cancel()
    } else {
      this.lost = true
    }
    this.schedule()
  }

  setPhase(phase: RuntimeHostPowerPhase): void {
    if (this.phase !== phase) {
      this.cancel()
      this.phase = phase
    }
    this.schedule()
  }

  dispose(): void {
    this.active = false
    this.cancel()
  }

  private cancel(): void {
    clearTimeout(this.timer)
    this.timer = undefined
  }

  private schedule(): void {
    if (!this.active || this.timer) {
      return
    }
    const off = this.phase === 'off'
    if (!off && (isRuntimeHostPowerHeld(this.phase) || !this.lost)) {
      return
    }
    const interval = off
      ? 600_000
      : Math.max(
          CONTACT_BACKOFF_MS[Math.min(this.attempt, CONTACT_BACKOFF_MS.length - 1)],
          this.lastContact + 30_000 - Date.now()
        )
    this.timer = setTimeout(() => {
      this.timer = undefined
      if (!off) {
        this.attempt++
      }
      void this.check()
        .catch(() => {})
        .finally(() => this.schedule())
    }, interval)
    this.timer.unref()
  }
}
