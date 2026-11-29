import { ENVIRONMENT_POWER_STOP_CONFIRM_MS } from '../../../../shared/remote-runtime/environment-power/environment-power-contract'
import type {
  RuntimeHostPower,
  RuntimeHostPowerFailure
} from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import { pollEnvironmentPower } from './environment-power-polling'
import type { EnvironmentPowerProvider, ProviderVerdict } from './environment-power-provider'
import type { ServerPowerRequest } from './server-power-source'

export type PowerFailure = Omit<RuntimeHostPowerFailure, 'at'>
export function waitForPowerStopReceipt(
  completion: Promise<RuntimeHostPower>,
  waitMs: number | undefined,
  read: () => RuntimeHostPower
) {
  if (waitMs === undefined) {
    return completion
  }
  const receipt = Promise.withResolvers<RuntimeHostPower>()
  const timer = setTimeout(() => receipt.resolve(read()), waitMs)
  return Promise.race([completion, receipt.promise]).finally(() => clearTimeout(timer))
}

export async function confirmEnvironmentPowerStop(
  provider: EnvironmentPowerProvider,
  request: ServerPowerRequest,
  issueCommand: boolean,
  contacted: () => boolean
): Promise<{ phase: 'on' | 'off' | 'unknown'; failure?: PowerFailure }> {
  const { signal, trigger } = request
  const stopped = issueCommand ? await provider.stop(request) : undefined
  signal.throwIfAborted()
  let last: ProviderVerdict = { ok: true, status: 'unknown' }
  let off = false
  await pollEnvironmentPower(
    signal,
    ENVIRONMENT_POWER_STOP_CONFIRM_MS,
    () => 5_000,
    async (bounded) => {
      const verdict = await provider.status({ signal: bounded, trigger })
      if (bounded.aborted) {
        return false
      }
      last = verdict
      off = verdict.ok && verdict.status === 'off' && !contacted()
      return off || (!!stopped && !stopped.ok && verdict.ok && verdict.status !== 'stopping')
    }
  )
  signal.throwIfAborted()
  return stopOutcome(last, stopped && !stopped.ok ? stopped.reason : undefined, off, contacted())
}

function stopOutcome(
  verdict: ProviderVerdict,
  commandFailure: PowerFailure['reason'] | undefined,
  off: boolean,
  contacted: boolean
): { phase: 'on' | 'off' | 'unknown'; failure?: PowerFailure } {
  const on = contacted || (verdict.ok && verdict.status === 'on')
  const phase = on ? 'on' : off ? 'off' : 'unknown'
  if (commandFailure) {
    return { phase, failure: { stage: 'stop', reason: commandFailure } }
  }
  if (phase === 'off') {
    return { phase }
  }
  if (!verdict.ok) {
    return { phase, failure: { stage: 'status', reason: verdict.reason } }
  }
  return {
    phase,
    failure: {
      stage: 'stop',
      reason: verdict.status === 'off' && contacted ? 'contradicted' : 'timeout'
    }
  }
}
