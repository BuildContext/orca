import type { DesktopPowerActionTrigger } from '../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import { isRuntimeHostPowerHeld } from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import { RemoteRuntimeClientError } from '../../../../shared/remote-runtime/remote-runtime-client-error'
import type { EnvironmentPowerSource } from '../../../runtime/hosts/server-power/environment-power-controller-registry'
import { isRuntimeEnvironmentManuallyDisconnected } from '../connectivity/runtime-environment-manual-disconnect'
import { environmentActivityQuery } from './runtime-environment-activity-query'
import { reloadEnvironmentPower, requireStopEntry } from './runtime-environment-power-ports'
import { readStopActivity, type CachedPowerActivityRows } from './runtime-environment-stop-activity'

export async function inspectEnvironmentPowerStop(
  id: string,
  source: EnvironmentPowerSource | DesktopPowerActionTrigger,
  rows: (id: string, revision: number) => CachedPowerActivityRows | null
) {
  await reloadEnvironmentPower(id)
  const entry = requireStopEntry(id, source)
  const before = entry.controller.read().phase
  const power = await entry.controller.check(source)
  const canRead =
    !isRuntimeHostPowerHeld(power.phase) && !isRuntimeEnvironmentManuallyDisconnected(id)
  const activity = await readStopActivity(
    canRead ? environmentActivityQuery(id, entry.pairingRevision) : async () => null,
    rows(id, entry.pairingRevision)
  )
  await reloadEnvironmentPower(id)
  if (requireStopEntry(id, source) !== entry) {
    throw new RemoteRuntimeClientError(
      'invalid_argument',
      'The server power configuration changed.'
    )
  }
  return {
    starting:
      before === 'starting' ||
      before === 'waiting-for-server' ||
      power.phase === 'starting' ||
      power.phase === 'waiting-for-server',
    ...activity
  }
}
