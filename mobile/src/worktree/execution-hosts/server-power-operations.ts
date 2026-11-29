import * as z from 'zod'
import { parseExecutionHostId } from '../../../../src/shared/execution-host/execution-host'
import {
  ENVIRONMENT_POWER_STOP_METHOD,
  ENVIRONMENT_POWER_WAKE_METHOD
} from '../../../../src/shared/remote-runtime/environment-power/environment-power-contract'
import { RECIPE_VM_PHONE_OPEN_HOLD_MS } from '../../../../src/shared/remote-runtime/recipe-vm-wake'
import type { MobileRelayHost } from '../../../../src/shared/remote-runtime/relay/mobile-relay-hosts-contract'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { defineRpcOperation, runRpcOperation } from '../../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../../transport/rpc/rpc-operation-result-reader'
import { canStartServer, canStopServer } from './server-host-power'
import { relayHostsFeed } from './relay-hosts-feed'
import { RPC_REQUEST_MIN_ACK_MS } from '../../transport/rpc/rpc-request-budget'
import { EnvironmentPowerStopInspectionSchema } from '../../../../src/shared/remote-runtime/environment-power/environment-power-stop-inspection'

const wake = defineRpcOperation({
  name: 'server.power-wake',
  method: ENVIRONMENT_POWER_WAKE_METHOD,
  acceptance: 'require-result-or-throw-message',
  barrier: 'on-settle',
  read: rpcResultVariant(
    'server-power-opening',
    z.object({ opening: z.enum(['up', 'waking', 'slept', 'wake-failed']) })
  )
})

const inspect = defineRpcOperation({
  name: 'server.power-inspect-stop',
  method: ENVIRONMENT_POWER_STOP_METHOD,
  acceptance: 'require-result-or-throw-message',
  barrier: 'on-settle',
  read: rpcResultVariant('server-power-stop-inspection', EnvironmentPowerStopInspectionSchema)
})

export async function inspectServerStop(
  desktop: RpcClient | null,
  hostId: MobileRelayHost['hostId']
) {
  const target = parseExecutionHostId(hostId)
  if (!desktop || !liveRelayHost(desktop, hostId)?.power?.canStop || target?.kind !== 'runtime') {
    return null
  }
  return runRpcOperation(
    desktop,
    inspect,
    { environment: target.environmentId, inspectOnly: true },
    { failWhenDisconnected: true, budgetSpansConnect: true, timeoutMs: 30_000 }
  )
}

const stop = defineRpcOperation({
  name: 'server.power-stop',
  method: ENVIRONMENT_POWER_STOP_METHOD,
  acceptance: 'require-result-or-throw-message',
  barrier: 'on-settle',
  read: rpcResultVariant(
    'server-power-stop-receipt',
    z.object({ phase: z.enum(['stopping', 'off']) })
  )
})

/** No grant or owner identity is ever taken from a persisted row or a sheet opened earlier. */
export function liveRelayHost(desktop: RpcClient | null, hostId: string | undefined) {
  return hostId?.startsWith('runtime:') && desktop?.getState() === 'connected'
    ? relayHostsFeed(desktop)
        .getSnapshot()
        ?.find((host) => host.hostId === hostId)
    : undefined
}

// Both calls go to the paired desktop, never the server whose power it manages. Never queue them for reconnect.
export async function requestServerWake(
  desktop: RpcClient,
  hostId: MobileRelayHost['hostId'],
  intent: 'open' | 'start'
) {
  const power = liveRelayHost(desktop, hostId)?.power
  const target = parseExecutionHostId(hostId)
  if (
    target?.kind !== 'runtime' ||
    !power?.canWake ||
    (intent === 'start' && !canStartServer(power))
  ) {
    return null
  }
  const { opening } = await runRpcOperation(
    desktop,
    wake,
    {
      environment: target.environmentId,
      intent,
      // Leave a reply window before the phone's deadline, even when the server isn't ready yet.
      waitMs: RECIPE_VM_PHONE_OPEN_HOLD_MS - RPC_REQUEST_MIN_ACK_MS
    },
    {
      timeoutMs: RECIPE_VM_PHONE_OPEN_HOLD_MS,
      budgetSpansConnect: true,
      failWhenDisconnected: true
    }
  )
  return opening
}

export async function requestConfirmedServerStop(
  desktop: RpcClient,
  hostId: MobileRelayHost['hostId']
) {
  const power = liveRelayHost(desktop, hostId)?.power
  const target = parseExecutionHostId(hostId)
  if (target?.kind !== 'runtime' || !power || !canStopServer(power)) {
    return null
  }
  const result = await runRpcOperation(
    desktop,
    stop,
    {
      environment: target.environmentId,
      acknowledgeAllWorkspaces: true,
      waitMs: RECIPE_VM_PHONE_OPEN_HOLD_MS
    },
    {
      failWhenDisconnected: true,
      budgetSpansConnect: true,
      timeoutMs: RECIPE_VM_PHONE_OPEN_HOLD_MS + RPC_REQUEST_MIN_ACK_MS
    }
  )
  return result
}
