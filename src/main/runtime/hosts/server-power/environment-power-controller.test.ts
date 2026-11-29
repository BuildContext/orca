import { setImmediate as nextTurn } from 'node:timers/promises'
import { expect, it } from 'vitest'
import { runtimeHostPowerRefusal } from '../../../../shared/remote-runtime/environment-power/environment-power-contract'
import type { EnvironmentPowerRecord } from '../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import type { RuntimeHostPowerPhase } from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import {
  EnvironmentPowerController,
  type EnvironmentPowerPorts
} from './environment-power-controller'

const command = { program: 'local-power-provider', args: [] }
const record: EnvironmentPowerRecord = {
  environmentId: 'server',
  createdAt: 1,
  pairingPublicKeyB64: 'paired-host',
  revision: 1,
  consentedAt: 2,
  commands: { start: command, stop: command, status: command },
  passEnv: [],
  autoWakeOnOpen: true,
  phone: { wake: false, stop: false },
  confirmedOffAt: 3
}

function poweredServer() {
  const started = Promise.withResolvers<void>()
  const startExit = Promise.withResolvers<void>()
  const probing = Promise.withResolvers<void>()
  const probeReply = Promise.withResolvers<boolean>()
  const commands: string[] = []
  const phases: RuntimeHostPowerPhase[] = []
  let running = false
  let reconnects = 0
  const ports: EnvironmentPowerPorts = {
    source: {
      run: async (op) => {
        commands.push(op)
        if (op === 'status') {
          return { ok: true, status: running ? 'running' : 'suspended' }
        }
        if (op === 'start') {
          started.resolve()
          await startExit.promise
          commands.push('start-exited')
        } else {
          running = false
        }
        return { ok: true, status: null }
      }
    },
    probe: () => {
      probing.resolve()
      return probeReply.promise
    },
    ready: () => false,
    persistOff: async () => {},
    publish: (power) => phases.push(power.phase),
    held: () => {},
    reconnect: () => {
      reconnects++
    }
  }
  return {
    controller: new EnvironmentPowerController(record, 'granted', ports),
    providerReportsRunning: () => {
      running = true
    },
    reconnects: () => reconnects,
    commands,
    phases,
    started,
    startExit,
    probing,
    probeReply
  }
}

it('shares one start across opens; background admission refuses and provider exit does not release either open', async () => {
  const vm = poweredServer()
  const { controller } = vm
  try {
    const finished: string[] = []
    const first = controller
      .open('workspace-open', 20_000)
      .then((outcome) => finished.push(outcome))
    await vm.started.promise
    expect(runtimeHostPowerRefusal(controller.read())?.code).toBe('runtime_environment_waking')
    // The provider accepted Start but still reports off while the server boots.
    vm.startExit.resolve()
    await vm.probing.promise
    const second = controller.open('phone', 20_000).then((outcome) => finished.push(outcome))
    await nextTurn()
    expect(vm.commands.filter((command) => command === 'start')).toHaveLength(1)
    expect(finished).toEqual([])
    controller.contact(true)
    expect(finished).toEqual([])
    expect(vm.commands).toEqual(['status', 'start', 'start-exited'])
    expect(runtimeHostPowerRefusal(controller.read())?.code).toBe('runtime_environment_waking')
    vm.probeReply.resolve(true)
    await Promise.all([first, second])
    expect(finished).toEqual(['up', 'up'])
    expect(controller.read().phase).toBe('on')
    expect(vm.reconnects()).toBe(1)
  } finally {
    controller.dispose()
  }
})

it('a later stop releases held opens as slept, fences stale readiness and waits for the physical start process', async () => {
  const vm = poweredServer()
  const { controller } = vm
  try {
    const first = controller.open('workspace-open', 20_000)
    const second = controller.open('settings', 20_000, 'start')
    await vm.started.promise
    // The provider may report on (and accept a readiness probe) before its start process exits.
    vm.providerReportsRunning()
    await controller.check('polling')
    await vm.probing.promise
    const accepted = controller.stop('sidebar', 0)
    const stopped = controller.stop('settings')
    expect(await Promise.all([first, second])).toEqual(['slept', 'slept'])
    expect((await accepted).phase).toBe('stopping')
    await expect(controller.ensureStarted('cli')).rejects.toMatchObject({
      code: 'runtime_environment_asleep'
    })
    expect(vm.commands).toEqual(['status', 'start', 'status'])
    vm.probeReply.resolve(true)
    vm.startExit.resolve()
    expect((await stopped).phase).toBe('off')
    expect(vm.commands).toEqual(['status', 'start', 'status', 'start-exited', 'stop', 'status'])
    expect(vm.phases).toEqual(['starting', 'waiting-for-server', 'stopping', 'off'])
    expect(vm.reconnects()).toBe(0)
  } finally {
    controller.dispose()
  }
})
