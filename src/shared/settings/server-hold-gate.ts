// Server hold is experimental: every layer shares this one opt-in gate.
import type { GlobalSettings } from './global-settings-types'

/** Only explicit `true` grants: new profiles store it from defaults; absent or `false` denies. */
export function isServerHoldEnabled(
  settings: Pick<GlobalSettings, 'experimentalServerHold'> | null | undefined
): boolean {
  return settings?.experimentalServerHold === true
}
