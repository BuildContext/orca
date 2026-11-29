import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { WebFrameMain } from 'electron'
import { EnvironmentPowerConfigSchema } from '../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import type {
  EnvironmentPowerConfigDescriptor,
  EnvironmentPowerAgentDraft
} from '../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import { readNodeFileHandleWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'

const MAX_DRAFT_BYTES = 64 * 1024
const LIFETIME_MS = 30 * 60_000

type Slot = { descriptor: EnvironmentPowerConfigDescriptor; path: string; timer: NodeJS.Timeout }

/** Only the initiating window may read its proposed commands. Paths are minted here, never supplied by callers. */
export class EnvironmentPowerAgentDrafts {
  private readonly frames = new WeakMap<WebFrameMain, Map<string, Slot>>()

  async create(frame: WebFrameMain, descriptor: EnvironmentPowerConfigDescriptor): Promise<string> {
    const path = join(tmpdir(), `orca-server-power-${randomUUID()}.json`)
    await writeFile(path, '', { flag: 'wx', mode: 0o600 })
    let slots = this.frames.get(frame)
    if (!slots) {
      slots = new Map()
      this.frames.set(frame, slots)
    }
    const old = slots.get(descriptor.environmentId)
    if (old) {
      this.remove(slots, old)
    }
    const entries = slots
    const slot: Slot = {
      descriptor,
      path,
      timer: setTimeout(() => this.remove(entries, slot), LIFETIME_MS).unref()
    }
    slots.set(descriptor.environmentId, slot)
    return path
  }

  private remove(slots: Map<string, Slot>, slot: Slot): void {
    if (slots.get(slot.descriptor.environmentId) === slot) {
      slots.delete(slot.descriptor.environmentId)
    }
    clearTimeout(slot.timer)
    void unlink(slot.path).catch(() => {})
  }

  async read(
    frame: WebFrameMain,
    descriptor: EnvironmentPowerConfigDescriptor
  ): Promise<EnvironmentPowerAgentDraft | null> {
    const slots = this.frames.get(frame)
    const slot = slots?.get(descriptor.environmentId)
    if (!slot || !slots) {
      return null
    }
    if (!isDeepStrictEqual(slot.descriptor, descriptor)) {
      this.remove(slots, slot)
      return null
    }
    try {
      const before = await lstat(slot.path)
      if (!before.isFile() || before.nlink !== 1) {
        return { state: 'invalid' }
      }
      const handle = await open(
        slot.path,
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
      )
      try {
        const opened = await handle.stat()
        if (
          !opened.isFile() ||
          opened.nlink !== 1 ||
          before.ino !== opened.ino ||
          before.dev !== opened.dev
        ) {
          return { state: 'invalid' }
        }
        const { buffer } = await readNodeFileHandleWithinLimit(handle, MAX_DRAFT_BYTES, {
          regularFileOnly: true
        })
        if (slots.get(descriptor.environmentId) !== slot) {
          return null
        }
        if (!buffer.length) {
          return { state: 'waiting' }
        }
        const parsed = EnvironmentPowerConfigSchema.shape.commands.safeParse(
          JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer))
        )
        if (!parsed.success) {
          return { state: 'invalid' }
        }
        return { state: 'ready', commands: parsed.data }
      } finally {
        await handle.close()
      }
    } catch {
      return { state: 'invalid' }
    }
  }
}
