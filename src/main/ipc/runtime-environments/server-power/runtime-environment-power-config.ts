import { isAbsolute } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { WebFrameMain } from 'electron'
import { environmentPowerConsentChange } from '../../../../shared/remote-runtime/environment-power/environment-power-consent-change'
import type {
  EnvironmentPowerConfigDescriptor,
  EnvironmentPowerConfigView
} from '../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import { classifyRuntimeEnvironmentHost } from '../../../../shared/remote-runtime/host-catalog/runtime-environment-host-kind'
import {
  isEphemeralVmRuntimeEnvironment,
  preferredEndpoint
} from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import type {
  EnvironmentPowerConfig,
  PowerCommand
} from '../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import {
  readEnvironmentPower,
  removeEnvironmentPower,
  saveEnvironmentPowerConfig
} from '../../../../shared/remote-runtime/host-store/runtime-environment-power-store'
import { resolveEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { resolveEnvironmentPowerProgram } from '../../../runtime/hosts/server-power/environment-power-command-runner'
import { runtimeHostKeyFingerprint } from '../catalog/runtime-environment-host-key'
import {
  checkEnvironmentPower,
  getEnvironmentPowerLocalDetail,
  invalidateEnvironmentPower,
  reloadEnvironmentPower
} from './runtime-environment-power-ports'

async function readTarget(root: string, environmentId: string) {
  const environment = await resolveEnvironment(root, environmentId)
  if (
    environment.id !== environmentId ||
    classifyRuntimeEnvironmentHost(environment).kind !== 'network' ||
    isEphemeralVmRuntimeEnvironment(environment) ||
    environment.connectionDependency ||
    environment.pendingSshAccessOperation
  ) {
    throw new Error('Power settings are only available for a directly paired network server.')
  }
  const pairingPublicKeyB64 = preferredEndpoint(environment).publicKeyB64
  return {
    identity: {
      environmentId,
      name: environment.name,
      createdAt: environment.createdAt,
      hostKeyFingerprint: runtimeHostKeyFingerprint(pairingPublicKeyB64)
    },
    pairingPublicKeyB64
  }
}

async function resolveDraft(config: EnvironmentPowerConfig): Promise<EnvironmentPowerConfig> {
  async function resolve(command: PowerCommand): Promise<PowerCommand> {
    const program = await resolveEnvironmentPowerProgram(command.program)
    if (!program || !isAbsolute(program)) {
      throw new Error('A power command could not be resolved to an absolute executable path.')
    }
    return { program, args: command.args }
  }
  const [start, stop, status] = await Promise.all([
    resolve(config.commands.start),
    resolve(config.commands.stop),
    resolve(config.commands.status)
  ])
  return { ...config, commands: { start, stop, status } }
}

async function mutateConfig(environmentId: string, write: () => Promise<unknown>): Promise<void> {
  invalidateEnvironmentPower(environmentId)
  try {
    await write()
  } finally {
    await reloadEnvironmentPower(environmentId)
  }
}

type Preview = {
  root: string
  descriptor: EnvironmentPowerConfigDescriptor
  config: EnvironmentPowerConfig
  pairingPublicKeyB64: string
}

export function createEnvironmentPowerConfigEditor(getUserDataPath: () => string) {
  const previews = new WeakMap<WebFrameMain, Preview>()
  return {
    async get(
      frame: WebFrameMain,
      environmentId: string,
      draft?: EnvironmentPowerConfig
    ): Promise<EnvironmentPowerConfigView> {
      const root = getUserDataPath()
      const [target, saved] = await Promise.all([
        readTarget(root, environmentId),
        readEnvironmentPower(root, environmentId)
      ])
      const record = saved?.record
      const descriptor = { ...target.identity, expectedRevision: record?.revision ?? null }
      const resolvedConfig = draft ? await resolveDraft(draft) : null
      if (resolvedConfig) {
        previews.set(frame, {
          root,
          descriptor,
          config: resolvedConfig,
          pairingPublicKeyB64: target.pairingPublicKeyB64
        })
      }
      const localDetail = getEnvironmentPowerLocalDetail(environmentId)
      return {
        descriptor,
        config: record
          ? {
              commands: record.commands,
              passEnv: record.passEnv,
              autoWakeOnOpen: record.autoWakeOnOpen,
              ...(record.idleShutdownMinutes === undefined
                ? {}
                : { idleShutdownMinutes: record.idleShutdownMinutes }),
              phone: record.phone
            }
          : null,
        consent: saved?.consent ?? null,
        resolvedConfig,
        ...(resolvedConfig &&
        saved?.consent === 'granted' &&
        environmentPowerConsentChange(saved.record, resolvedConfig) === 'revoke'
          ? { onlyRevokes: true as const }
          : {}),
        ...(localDetail === undefined ? {} : { localDetail })
      }
    },
    async save(
      frame: WebFrameMain,
      descriptor: EnvironmentPowerConfigDescriptor,
      config: EnvironmentPowerConfig,
      consent: boolean
    ) {
      const preview = previews.get(frame)
      if (
        !preview ||
        preview.root !== getUserDataPath() ||
        !isDeepStrictEqual(descriptor, preview.descriptor) ||
        !isDeepStrictEqual(config, preview.config)
      ) {
        throw new Error('Preview the exact local commands and permissions again before saving.')
      }
      previews.delete(frame)
      const { environmentId, createdAt, expectedRevision } = preview.descriptor
      // The worker checks this preview's pairing, eligibility and revision again before writing.
      await mutateConfig(environmentId, () =>
        saveEnvironmentPowerConfig(preview.root, {
          environmentId,
          createdAt,
          expectedRevision,
          pairingPublicKeyB64: preview.pairingPublicKeyB64,
          config: preview.config,
          consent
        })
      )
      return checkEnvironmentPower(environmentId, 'settings')
    },
    async remove(descriptor: EnvironmentPowerConfigDescriptor): Promise<void> {
      const { environmentId, createdAt, hostKeyFingerprint, expectedRevision } = descriptor
      const root = getUserDataPath()
      await mutateConfig(environmentId, async () => {
        const { identity } = await readTarget(root, environmentId)
        if (
          identity.createdAt !== createdAt ||
          identity.hostKeyFingerprint !== hostKeyFingerprint
        ) {
          throw new Error('The paired server changed. Reload its power settings and retry.')
        }
        await removeEnvironmentPower(root, { environmentId, createdAt, expectedRevision })
      })
    }
  }
}
