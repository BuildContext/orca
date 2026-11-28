import {
  RUNTIME_IDLE_STOPPED_ERROR_CODE,
  RUNTIME_IDLE_STOPPED_MESSAGE
} from '../orcad-lifecycle/orcad-idle-stop-signal'
import {
  RUNTIME_ENVIRONMENT_ASLEEP_ERROR_CODE,
  RUNTIME_ENVIRONMENT_ASLEEP_MESSAGE
} from '../recipe-vm-wake'
import { RemoteRuntimeClientError } from '../remote-runtime-client-error'

export type RuntimeHostHold = {
  source: 'recipe-vm' | 'wsl-idle-stop' | 'server-power'
  code: string
  message: string
}

export const RECIPE_VM_HOLD: RuntimeHostHold = {
  source: 'recipe-vm',
  code: RUNTIME_ENVIRONMENT_ASLEEP_ERROR_CODE,
  message: RUNTIME_ENVIRONMENT_ASLEEP_MESSAGE
}

export const WSL_IDLE_STOP_HOLD: RuntimeHostHold = {
  source: 'wsl-idle-stop',
  code: RUNTIME_IDLE_STOPPED_ERROR_CODE,
  message: RUNTIME_IDLE_STOPPED_MESSAGE
}

export function assertRuntimeHostAdmitted(hold: RuntimeHostHold | null): void {
  if (hold) {
    throw new RemoteRuntimeClientError(hold.code, hold.message)
  }
}
