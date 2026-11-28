import {
  ENVIRONMENT_POWER_STATUS_METHOD,
  ENVIRONMENT_POWER_STOP_METHOD,
  ENVIRONMENT_POWER_WAKE_METHOD
} from '../../../../../shared/remote-runtime/environment-power/environment-power-contract'
import {
  EnvironmentPowerStatusParams,
  EnvironmentPowerStopParams,
  EnvironmentPowerWakeParams
} from '../../../../../shared/rpc-contract/host-management/environment-power-params'
import { defineMethod } from '../../core'
import { authorizeEnvironmentPower } from './environment-power-authorization'

export const ENVIRONMENT_POWER_METHODS = [
  defineMethod({
    name: ENVIRONMENT_POWER_WAKE_METHOD,
    permission: 'workspace',
    params: EnvironmentPowerWakeParams,
    handler: async ({ environment, intent, waitMs }, context) => {
      const { service, source } = authorizeEnvironmentPower(context, environment, 'wake')
      return { opening: await service.wake(environment, intent, source, waitMs) }
    }
  }),
  defineMethod({
    name: ENVIRONMENT_POWER_STOP_METHOD,
    permission: 'workspace',
    params: EnvironmentPowerStopParams,
    handler: async ({ environment }, context) => {
      const { service, source } = authorizeEnvironmentPower(context, environment, 'stop')
      return { power: await service.stop(environment, source) }
    }
  }),
  defineMethod({
    name: ENVIRONMENT_POWER_STATUS_METHOD,
    permission: 'workspace',
    params: EnvironmentPowerStatusParams,
    handler: async ({ environment, check }, context) => {
      const { service } = authorizeEnvironmentPower(context, environment, 'status')
      const power = check
        ? await service.check(environment)
        : (service.controller(environment)?.read() ?? null)
      return { power }
    }
  })
] as const
