import type { ServerPowerStatus } from './server-power-source'

export function parseEnvironmentPowerStatusOutput(stdout: string): ServerPowerStatus | null {
  const line = stdout.endsWith('\r\n')
    ? stdout.slice(0, -2)
    : stdout.endsWith('\n')
      ? stdout.slice(0, -1)
      : stdout
  switch (line) {
    case 'on':
      return 'running'
    case 'off':
      return 'suspended'
    case 'starting':
      return 'resuming'
    case 'stopping':
      return 'suspending'
    case 'unknown':
      return 'unknown'
    default:
      return null
  }
}
