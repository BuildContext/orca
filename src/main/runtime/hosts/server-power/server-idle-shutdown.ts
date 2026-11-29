const SAMPLE_MS = 30_000
const MAX_GAP_MS = 2 * SAMPLE_MS

/** The remote clock need not match this desktop: a changed input stamp or PTY incarnation starts a fresh interval here. */
export type IdleInputStamps = ReadonlyMap<string, number | null>

type Ports = {
  idleInputs(runtimeId: string, signal: AbortSignal): Promise<IdleInputStamps | null>
  confirmOn(signal: AbortSignal): Promise<boolean>
  stop(): Promise<unknown>
  publish(deadline: number | null): void
}

function unchanged(previous: IdleInputStamps | null, next: IdleInputStamps): boolean {
  if (!previous || previous.size !== next.size) {
    return false
  }
  for (const [pty, stamp] of next) {
    if (previous.get(pty) !== stamp) {
      return false
    }
  }
  return true
}

export class ServerIdleShutdown {
  private runtimeId: string | null = null
  private spent = false
  private timer?: NodeJS.Timeout
  private sample?: AbortController
  private previous: IdleInputStamps | null = null
  private lastSample = 0
  private deadline: number | null = null
  private dueAt = 0

  constructor(
    private readonly idleMs: number,
    private readonly ports: Ports
  ) {}

  setAvailable(runtimeId: string | null, off = false): void {
    if (off) {
      this.spent = false
    }
    if (this.runtimeId !== runtimeId) {
      this.runtimeId = runtimeId
      this.restart()
    }
  }

  reset(): void {
    this.spent = false
    this.restart()
  }

  private restart(): void {
    clearTimeout(this.timer)
    this.sample?.abort()
    this.previous = null
    this.setDeadline(null)
    if (this.runtimeId && !this.spent) {
      this.schedule(0)
    }
  }

  private setDeadline(at: number | null): void {
    if (this.deadline !== at) {
      this.deadline = at
      this.ports.publish(at)
    }
  }

  private schedule(ms: number): void {
    this.timer = setTimeout(() => void this.observe(), ms).unref()
  }

  private async observe(): Promise<void> {
    const runtimeId = this.runtimeId
    if (!runtimeId || this.spent) {
      return
    }
    const sample = new AbortController()
    this.sample = sample
    const started = Date.now()
    if (started < this.lastSample || started - this.lastSample > MAX_GAP_MS) {
      this.previous = null
      this.setDeadline(null)
    }
    const due = this.deadline !== null && performance.now() >= this.dueAt
    try {
      if (due && !(await this.ports.confirmOn(sample.signal))) {
        if (!sample.signal.aborted) {
          this.previous = null
        }
        return
      }
      if (sample.signal.aborted) {
        return
      }
      const inputs = await this.ports.idleInputs(runtimeId, sample.signal)
      const now = Date.now()
      if (sample.signal.aborted) {
        return
      }
      if (
        !inputs ||
        now < started ||
        now - started > MAX_GAP_MS ||
        (this.previous && now - this.lastSample > MAX_GAP_MS)
      ) {
        this.previous = null
        return
      }
      const same = unchanged(this.previous, inputs)
      this.previous = inputs
      if (!same) {
        this.dueAt = performance.now() + this.idleMs
        this.setDeadline(now + this.idleMs)
      } else if (due) {
        // Spend before publishing or invoking Stop; a failed provider action is never retried.
        this.spent = true
        this.setDeadline(null)
        if (!sample.signal.aborted) {
          void this.ports.stop().catch(() => {})
        }
      }
    } catch {
      if (!sample.signal.aborted) {
        this.previous = null
      }
    } finally {
      if (!sample.signal.aborted) {
        this.lastSample = Date.now()
        if (!this.previous) {
          this.setDeadline(null)
        }
        if (this.runtimeId && !this.spent) {
          this.schedule(
            this.deadline === null
              ? SAMPLE_MS
              : Math.min(SAMPLE_MS, Math.max(0, Math.ceil(this.dueAt - performance.now())))
          )
        }
      }
    }
  }
}
