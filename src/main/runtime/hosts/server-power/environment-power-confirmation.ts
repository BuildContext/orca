/** Store revisions are compare-and-swap: a late off write must not overtake newer contact. */
export class EnvironmentPowerConfirmation {
  private pending?: { off: boolean; write: Promise<void> }
  private disposed = false

  constructor(
    private off: boolean,
    private readonly persist: (at: number | null) => Promise<void>
  ) {}

  set(at: number | null): void {
    const off = at !== null
    if (this.pending ? this.pending.off === off : this.off === off) {
      return
    }
    const write = (this.pending?.write ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        if (!this.disposed && off !== this.off) {
          await this.persist(at)
          this.off = off
        }
      })
    this.pending = { off, write }
    void write
      .catch(() => {
        console.warn('[environment-power] could not persist server power observation')
      })
      .finally(() => {
        if (this.pending?.write === write) {
          this.pending = undefined
        }
      })
  }

  settled(): Promise<void> | undefined {
    return this.pending?.write
  }

  dispose(): void {
    this.disposed = true
  }
}
