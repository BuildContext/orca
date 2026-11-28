import { CLI_AGENT_CALLER_CLIENT_CAPABILITY } from '../../../../../shared/remote-runtime/cli-agent-caller-capability'
import { RemoteRuntimeClientError } from '../../../../../shared/remote-runtime/remote-runtime-client-error'
import {
  getEnvironmentPowerService,
  type EnvironmentPowerService,
  type EnvironmentPowerSource
} from '../../../hosts/server-power/environment-power-controller-registry'
import { isHostOwnPhone } from '../../callers/host-own-phone'
import type { RpcContext } from '../../core'

type PowerAction = 'wake' | 'stop' | 'status'

export function authorizeEnvironmentPower(
  context: RpcContext,
  environment: string,
  action: PowerAction
): { service: EnvironmentPowerService; source: EnvironmentPowerSource } {
  const service = getEnvironmentPowerService()
  const { caller, callerScope, clientKind, pairedDeviceId, pairedDeviceParentId } = context
  const directClient =
    !context.plugin && !context.clientCapabilities?.includes(CLI_AGENT_CALLER_CLIENT_CAPABILITY)
  let source: EnvironmentPowerSource | undefined
  if (
    directClient &&
    (callerScope === undefined || callerScope.kind === 'owner') &&
    pairedDeviceId === undefined &&
    pairedDeviceParentId === undefined
  ) {
    if (caller?.kind === 'desktop' && clientKind !== 'mobile') {
      source = 'desktop'
    } else if (caller?.kind === 'local-cli' && !caller.inferred && clientKind === undefined) {
      source = 'cli'
    }
  } else if (
    directClient &&
    caller?.kind === 'paired-device' &&
    !caller.agent &&
    pairedDeviceId?.trim() &&
    caller.deviceId === pairedDeviceId &&
    callerScope?.kind === 'mobile' &&
    !callerScope.delegated &&
    isHostOwnPhone(context) &&
    action !== 'status' &&
    service?.phone(environment)?.[action] === true
  ) {
    source = 'phone'
  }
  if (!source) {
    throw new RemoteRuntimeClientError('forbidden', 'This caller cannot manage server power.')
  }
  if (!service) {
    throw new RemoteRuntimeClientError(
      'incompatible_runtime',
      'Server power management requires the desktop that owns this pairing.'
    )
  }
  return { service, source }
}
