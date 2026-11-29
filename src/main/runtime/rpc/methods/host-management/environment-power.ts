import {
  ENVIRONMENT_POWER_STATUS_METHOD,
  ENVIRONMENT_POWER_STOP_METHOD,
  ENVIRONMENT_POWER_WAKE_METHOD
} from '../../../../../shared/remote-runtime/environment-power/environment-power-contract'
import { RemoteRuntimeClientError } from '../../../../../shared/remote-runtime/remote-runtime-client-error'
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
    handler: async (params, context) => {
      const { environment } = params
      const { service, source } = authorizeEnvironmentPower(context, environment, 'stop')
      if ('inspectOnly' in params) {
        return service.inspectStop(environment, source)
      }
      const power = await service.stop(environment, source, params.waitMs)
      if (power.phase !== 'stopping' && power.phase !== 'off') {
        throw new RemoteRuntimeClientError(
          'runtime_error',
          power.failure
            ? `Server shutdown failed (${power.failure.stage}: ${power.failure.reason}).`
            : 'The shutdown was superseded. Check the server’s power state.'
        )
      }
      return { phase: power.phase }
    }
  }),
  defineMethod({
    name: ENVIRONMENT_POWER_STATUS_METHOD,
    permission: 'workspace',
    params: EnvironmentPowerStatusParams,
    handler: async ({ environment, check }, context) => {
      const { service, source } = authorizeEnvironmentPower(context, environment, 'status')
      const power = check
        ? await service.check(environment, source)
        : (service.controller(environment)?.read() ?? null)
      return { power }
    }
  })
] as const
