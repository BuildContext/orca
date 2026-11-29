import { afterEach, expect, it, vi } from 'vitest'
import { ServerIdleShutdown, type IdleInputStamps } from './server-idle-shutdown'

const minute = 60_000
const interval = 5 * minute
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)

afterEach(() => vi.useRealTimers())

function desktop() {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] })
  let inputs: IdleInputStamps | null = new Map()
  let on = true
  let stopAttempts = 0
  let deadline: number | null = null
  let status = async () => on
  const timer = new ServerIdleShutdown(interval, {
    idleInputs: async () => inputs,
    confirmOn: () => status(),
    stop: async () => {
      stopAttempts++
      throw new Error('Fake provider refused Stop')
    },
    publish: (at) => {
      deadline = at
    }
  })
  timer.setAvailable('runtime-a')
  return {
    timer,
    deadline: () => deadline,
    attempts: () => stopAttempts,
    input: (next: IdleInputStamps | null) => {
      inputs = next
    },
    power: (running: boolean) => {
      on = running
    },
    checking: (check: () => Promise<boolean>) => {
      status = check
    }
  }
}

it('requires a full observed idle interval, checks fresh status and activity at expiry, and never retries Stop', async () => {
  const host = desktop()
  await advance(interval - 1)
  host.power(false)
  await advance(1)
  expect(host.deadline()).toBeNull()
  host.power(true)
  await advance(30_000 + interval - 1)
  host.input(null)
  await advance(1)
  expect(host.deadline()).toBeNull()
  host.input(new Map([['shell', 10]]))
  await advance(30_000 + interval - 1)
  host.input(new Map([['shell', 11]]))
  await advance(1)
  expect(host.deadline()).toBe(Date.now() + interval)
  expect(host.attempts()).toBe(0)
  await advance(interval * 3)
  expect(host.attempts()).toBe(1)
  expect(host.deadline()).toBeNull()
})

it('discards stale expiry checks on reset, contact loss, replacement and long sampling gaps', async () => {
  const host = desktop()
  const pending = Promise.withResolvers<boolean>()
  host.checking(() => pending.promise)
  await advance(interval)
  host.timer.reset()
  pending.resolve(true)
  await advance(0)
  expect(host.attempts()).toBe(0)
  expect(host.deadline()).toBe(Date.now() + interval)
  await advance(interval - 1)
  host.timer.setAvailable(null, true)
  await advance(interval * 2)
  expect(host.deadline()).toBeNull()
  host.timer.setAvailable('runtime-b')
  await advance(interval - 1)
  vi.setSystemTime(Date.now() + interval * 2)
  await advance(1)
  expect(host.deadline()).toBe(Date.now() + interval)
  expect(host.attempts()).toBe(0)
  await advance(interval)
  expect(host.attempts()).toBe(1)
})
