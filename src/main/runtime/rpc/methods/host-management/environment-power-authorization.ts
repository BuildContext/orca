import { CLI_AGENT_CALLER_CLIENT_CAPABILITY } from '../../../../../shared/remote-runtime/cli-agent-caller-capability'
import { RemoteRuntimeClientError } from '../../../../../shared/remote-runtime/remote-runtime-client-error'
import {
  getEnvironmentPowerService,
  isEnvironmentPowerEnabled,
  type EnvironmentPowerService,
  type EnvironmentPowerSource
} from '../../../hosts/server-power/environment-power-controller-registry'
import { isHostOwnPhone } from '../../callers/host-own-phone'
import type { RpcContext } from '../../core'

type PowerAction = 'wake' | 'stop' | 'status'

function isDirectPowerClient(context: RpcContext): boolean {
  return (
    !context.plugin && !context.clientCapabilities?.includes(CLI_AGENT_CALLER_CLIENT_CAPABILITY)
  )
}

/** Only this authenticated principal can see or exercise the desktop's per-phone power grants. */
export function isEnvironmentPowerPhone(context: RpcContext): boolean {
  const { caller, callerScope, pairedDeviceId } = context
  return (
    caller?.kind === 'paired-device' &&
    !caller.agent &&
    !!pairedDeviceId?.trim() &&
    caller.deviceId === pairedDeviceId &&
    callerScope?.kind === 'mobile' &&
    !callerScope.delegated &&
    isHostOwnPhone(context) &&
    isDirectPowerClient(context)
  )
}

export function authorizeEnvironmentPower(
  context: RpcContext,
  environment: string,
  action: PowerAction
): { service: EnvironmentPowerService; source: EnvironmentPowerSource } {
  if (!isEnvironmentPowerEnabled()) {
    throw new RemoteRuntimeClientError(
      'incompatible_runtime',
      'Server hold is off. Turn on Server hold in Settings → Advanced → Experimental on the owning desktop.'
    )
  }
  const service = getEnvironmentPowerService()
  const { caller, callerScope, clientKind, pairedDeviceId, pairedDeviceParentId } = context
  let source: EnvironmentPowerSource | undefined
  if (
    isDirectPowerClient(context) &&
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
    isEnvironmentPowerPhone(context) &&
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
