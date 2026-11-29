import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CLI_AGENT_CALLER_CLIENT_CAPABILITY } from '../../../../../shared/remote-runtime/cli-agent-caller-capability'
import type { RuntimeHostPower } from '../../../../../shared/remote-runtime/host-status/runtime-host-power'
import {
  getEnvironmentPowerController,
  registerEnvironmentPowerService,
  setServerHoldEnabledCheck
} from '../../../hosts/server-power/environment-power-controller-registry'
import type { EnvironmentPowerController } from '../../../hosts/server-power/environment-power-controller'
import { OrcaRuntimeService } from '../../../orca-runtime'
import { RpcDispatcher } from '../../dispatcher'
import {
  rpcContextFromTransport,
  type RpcDispatchStreamingOptions
} from '../../dispatch/dispatcher-stream-options'
import { ENVIRONMENT_POWER_METHODS } from './environment-power'

const runtime = new OrcaRuntimeService(null)
const [wake, stop, status] = ENVIRONMENT_POWER_METHODS
const environment = 'server-1'
const request = { id: 'power', authToken: 'local', method: status.name }
const phone: RpcDispatchStreamingOptions = {
  clientKind: 'mobile',
  pairedDeviceId: 'phone-1',
  callerScope: { kind: 'mobile', delegated: false }
}
const cli: RpcDispatchStreamingOptions = {
  caller: { kind: 'local-cli' },
  callerScope: { kind: 'owner' }
}
const desktop: RpcDispatchStreamingOptions = { caller: { kind: 'desktop' }, clientKind: 'runtime' }
const paired = { kind: 'runtime-paired', grants: [] } as const
const plugin = { key: 'plugin', name: 'Plugin' }
const denied: [string, RpcDispatchStreamingOptions | undefined][] = [
  ['no identity', undefined],
  ['unstamped owner', { callerScope: { kind: 'owner' } }],
  ['unnamed runtime', { clientKind: 'runtime' }],
  ['local plugin', { ...desktop, plugin }],
  ['paired plugin', { ...phone, plugin }],
  ['paired runtime', { clientKind: 'runtime', pairedDeviceId: 'other', callerScope: paired }],
  ['CLI with paired scope', { ...cli, callerScope: paired }],
  ['desktop with paired device', { ...desktop, pairedDeviceId: 'other' }],
  ['desktop with mobile metadata', { ...desktop, clientKind: 'mobile' }],
  ['phone without device', { ...phone, pairedDeviceId: undefined }],
  ['phone without scope', { ...phone, callerScope: undefined }],
  ['phone with owner scope', { ...phone, callerScope: { kind: 'owner' } }],
  [
    'phone with conflicting identity',
    { ...phone, caller: { kind: 'paired-device', deviceId: 'other' } }
  ],
  [
    'agent using a phone pairing',
    { ...phone, caller: { kind: 'paired-device', deviceId: 'phone-1', agent: true } }
  ],
  [
    'conflicting agent capability',
    {
      ...phone,
      caller: { kind: 'paired-device', deviceId: 'phone-1' },
      clientCapabilities: [CLI_AGENT_CALLER_CLIENT_CAPABILITY]
    }
  ],
  ['delegated phone', { ...phone, pairedDeviceParentId: 'parent' }],
  ['delegated scope', { ...phone, callerScope: { kind: 'mobile', delegated: true } }]
]

// Invoke admitted handlers directly: the mobile allowlist is an additional, independent gate.
function actions(transport: RpcDispatchStreamingOptions | undefined) {
  const context = rpcContextFromTransport(runtime, request, transport, undefined)
  return {
    wake: () => wake.handler({ environment, intent: 'start' }, context),
    inspect: () => stop.handler({ environment, inspectOnly: true }, context),
    stop: () =>
      stop.handler({ environment, acknowledgeAllWorkspaces: true, waitMs: 12_000 }, context),
    check: () => status.handler({ environment, check: true }, context),
    read: () => status.handler({ environment }, context)
  }
}

const power: RuntimeHostPower = {
  phase: 'off',
  observedAt: 1,
  autoWakeOnOpen: false,
  consent: 'granted'
}
const forbidden = { code: 'forbidden' }
let grants: { wake: boolean; stop: boolean } | undefined
let effects: string[]

beforeEach(() => {
  grants = undefined
  effects = []
  setServerHoldEnabledCheck(() => true)
  registerEnvironmentPowerService({
    controller: () => undefined,
    phone: (id) => (id === environment ? grants : undefined),
    check: async () => {
      effects.push('check')
      return power
    },
    inspectStop: async () => ({
      starting: false,
      verified: true,
      agents: [],
      bots: [],
      openTerminals: 0
    }),
    wake: async (_id, _intent, source) => {
      effects.push(`${source}:wake`)
      return 'up'
    },
    stop: async (_id, source) => {
      effects.push(`${source}:stop`)
      return power
    }
  })
})
afterEach(() => {
  registerEnvironmentPowerService(undefined)
  setServerHoldEnabledCheck(undefined)
})

describe('environment power authority', () => {
  it.each(denied)('denies %s even with both phone grants', async (_label, transport) => {
    grants = { wake: true, stop: true }
    for (const action of Object.values(actions(transport))) {
      await expect(action()).rejects.toMatchObject(forbidden)
    }
    expect(effects).toEqual([])
  })

  it('allows only the independently granted own-phone operations, never status', async () => {
    const call = actions(phone)
    for (const flags of [undefined, { wake: false, stop: false }]) {
      grants = flags
      await expect(call.wake()).rejects.toMatchObject(forbidden)
      await expect(call.stop()).rejects.toMatchObject(forbidden)
    }
    grants = { wake: true, stop: false }
    await expect(call.wake()).resolves.toEqual({ opening: 'up' })
    await expect(call.stop()).rejects.toMatchObject(forbidden)
    await expect(call.inspect()).rejects.toMatchObject(forbidden)
    grants = { wake: false, stop: true }
    await expect(call.wake()).rejects.toMatchObject(forbidden)
    await expect(call.inspect()).resolves.toMatchObject({ verified: true, openTerminals: 0 })
    await expect(call.stop()).resolves.toEqual({ phase: 'off' })
    grants = { wake: true, stop: true }
    await expect(call.read()).rejects.toMatchObject(forbidden)
    await expect(call.check()).rejects.toMatchObject(forbidden)
    expect(effects).toEqual(['phone:wake', 'phone:stop'])
  })

  it('refuses every caller and exposes no controller while server hold is off', async () => {
    registerEnvironmentPowerService({
      controller: (id) =>
        id === environment
          ? // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only read() is exercised; the gate must hide even this stub.
            ({ read: () => power } as unknown as EnvironmentPowerController)
          : undefined,
      phone: () => grants,
      check: async () => power,
      inspectStop: async () => ({
        starting: false,
        verified: true,
        agents: [],
        bots: [],
        openTerminals: 0
      }),
      wake: async () => 'up',
      stop: async () => power
    })
    expect(getEnvironmentPowerController(environment)).toBeDefined()
    setServerHoldEnabledCheck(() => false)
    grants = { wake: true, stop: true }
    for (const transport of [cli, desktop, phone]) {
      for (const action of Object.values(actions(transport))) {
        await expect(action()).rejects.toMatchObject({ code: 'incompatible_runtime' })
      }
    }
    expect(getEnvironmentPowerController(environment)).toBeUndefined()
    expect(effects).toEqual([])
  })

  it('allows both local transports and only runs status on explicit check', async () => {
    for (const owner of [cli, desktop]) {
      const call = actions(owner)
      await expect(call.read()).resolves.toEqual({ power: null })
      await expect(call.check()).resolves.toEqual({ power })
      await expect(call.stop()).resolves.toEqual({ phase: 'off' })
      await expect(call.wake()).resolves.toEqual({ opening: 'up' })
    }
    expect(effects).toEqual([
      'check',
      'cli:stop',
      'cli:wake',
      'check',
      'desktop:stop',
      'desktop:wake'
    ])
  })

  it('rejects provider configuration and stop without acknowledgment before dispatch', async () => {
    const dispatcher = new RpcDispatcher({ runtime, methods: ENVIRONMENT_POWER_METHODS })
    for (const [method, params] of [
      [wake.name, { environment, intent: 'start', program: 'unsafe' }],
      [status.name, { environment, check: true, env: {} }],
      [stop.name, { environment, acknowledgeAllWorkspaces: true, args: [] }],
      [stop.name, { environment, acknowledgeAllWorkspaces: true, waitMs: 300_001 }],
      [stop.name, { environment, acknowledgeAllWorkspaces: true, waitMs: -1 }],
      [stop.name, { environment }]
    ] as const) {
      const reply = await dispatcher.dispatch({ ...request, method, params }, cli)
      expect(reply).toMatchObject({ ok: false, error: { code: 'invalid_argument' } })
    }
    expect(effects).toEqual([])
  })
})
