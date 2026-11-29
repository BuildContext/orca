import { isDeepStrictEqual } from 'node:util'
import { ipcMain, type IpcMainInvokeEvent, type WebFrameMain } from 'electron'
import { z } from 'zod'
import { EnvironmentPowerConfigSchema } from '../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import { getEnvironmentPowerService } from '../../../runtime/hosts/server-power/environment-power-controller-registry'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import { isTrustedUIRenderer } from '../../ui'
import { createEnvironmentPowerConfigEditor } from './runtime-environment-power-config'
import { EnvironmentPowerAgentDrafts } from './runtime-environment-agent-drafts'
import {
  checkEnvironmentPower,
  getEnvironmentPowerLocalDetail,
  resetEnvironmentIdleShutdown,
  stopEnvironmentPower,
  wakeEnvironmentPower
} from './runtime-environment-power-ports'

function desktopOnly<T>(schema: z.ZodType<T>, invoke: (args: T, frame: WebFrameMain) => unknown) {
  return (event: IpcMainInvokeEvent, input: unknown): unknown => {
    const { sender, senderFrame } = event
    if (!isTrustedUIRenderer(sender) || !senderFrame || senderFrame !== sender.mainFrame) {
      throw new Error('Power settings and actions are only available in the owning desktop window.')
    }
    const parsed = schema.safeParse(input)
    if (!parsed.success) {
      throw new Error('Invalid environment power request.')
    }
    return invoke(parsed.data, senderFrame)
  }
}

export function registerRuntimeEnvironmentPowerHandlers(
  getUserDataPath: () => string,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  const target = z.strictObject({ environmentId: z.string().min(1) })
  const action = target.extend({ trigger: z.enum(['settings', 'sidebar']) })
  const descriptor = target.extend({
    name: z.string(),
    createdAt: z.number().finite(),
    hostKeyFingerprint: z.string().regex(/^[0-9a-f]{32}$/),
    expectedRevision: z.number().int().nonnegative().nullable()
  })
  const editor = createEnvironmentPowerConfigEditor(getUserDataPath)
  const drafts = new EnvironmentPowerAgentDrafts()
  ipc.handle(
    'runtimeEnvironments:beginPowerAgentDraft',
    desktopOnly(z.strictObject({ descriptor }), async ({ descriptor: expected }, frame) => {
      const current = await editor.get(frame, expected.environmentId)
      if (!isDeepStrictEqual(current.descriptor, expected)) {
        throw new Error('The paired server changed.')
      }
      return drafts.create(frame, current.descriptor)
    })
  )
  ipc.handle(
    'runtimeEnvironments:readPowerAgentDraft',
    desktopOnly(z.strictObject({ descriptor }), ({ descriptor: expected }, frame) =>
      drafts.read(frame, expected)
    )
  )
  ipc.handle(
    'runtimeEnvironments:getPowerConfig',
    desktopOnly(target.extend({ config: EnvironmentPowerConfigSchema.optional() }), (args, frame) =>
      editor.get(frame, args.environmentId, args.config)
    )
  )
  ipc.handle(
    'runtimeEnvironments:savePowerConfig',
    desktopOnly(
      z.strictObject({ descriptor, config: EnvironmentPowerConfigSchema, consent: z.boolean() }),
      (args, frame) => editor.save(frame, args.descriptor, args.config, args.consent)
    )
  )
  ipc.handle(
    'runtimeEnvironments:removePowerConfig',
    desktopOnly(z.strictObject({ descriptor }), (args) => editor.remove(args.descriptor))
  )
  ipc.handle(
    'runtimeEnvironments:resetIdleShutdown',
    desktopOnly(target, ({ environmentId }) => resetEnvironmentIdleShutdown(environmentId))
  )
  ipc.handle(
    'runtimeEnvironments:checkPower',
    desktopOnly(target, async ({ environmentId }) => {
      const power = await checkEnvironmentPower(environmentId, 'settings')
      const localDetail = getEnvironmentPowerLocalDetail(environmentId)
      return { power, ...(localDetail === undefined ? {} : { localDetail }) }
    })
  )
  ipc.handle(
    'runtimeEnvironments:inspectPowerStop',
    desktopOnly(action, ({ environmentId, trigger }) => {
      const service = getEnvironmentPowerService()
      if (!service) {
        throw new Error('Server power is unavailable.')
      }
      return service.inspectStop(environmentId, trigger)
    })
  )
  ipc.handle(
    'runtimeEnvironments:powerOn',
    desktopOnly(
      action.extend({
        trigger: z.enum(['settings', 'sidebar', 'workspace-open']),
        expectedPairingRevision: z.number().int().optional()
      }),
      ({ environmentId, trigger, expectedPairingRevision }) =>
        wakeEnvironmentPower(environmentId, 'start', trigger, undefined, expectedPairingRevision)
    )
  )
  ipc.handle(
    'runtimeEnvironments:powerOff',
    desktopOnly(
      action.extend({ acknowledgeAllWorkspaces: z.literal(true) }),
      ({ environmentId, trigger }) => stopEnvironmentPower(environmentId, trigger)
    )
  )
  ipc.handle(
    'runtimeEnvironments:openPowered',
    desktopOnly(target, ({ environmentId }) =>
      wakeEnvironmentPower(environmentId, 'open', 'workspace-open')
    )
  )
}
