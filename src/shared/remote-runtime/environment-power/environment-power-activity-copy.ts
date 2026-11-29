import type { EnvironmentPowerStopInspection } from './environment-power-stop-inspection'

type Translate = (key: string, fallback: string, values?: Record<string, string | number>) => string

export function stopActivityLines(
  activity: EnvironmentPowerStopInspection | null,
  t: Translate
): string[] {
  const lines: string[] = []
  if (activity?.agents.length) {
    lines.push(
      t('environmentPower.activity.agents', 'Agents and workers: {{names}}', {
        names: activity.agents.join(', ')
      })
    )
  }
  if (activity?.bots.length) {
    lines.push(
      t('environmentPower.activity.bots', 'Bots: {{names}}', { names: activity.bots.join(', ') })
    )
  }
  if (!activity?.verified) {
    lines.push(t('environmentPower.activity.partial', 'Could not verify all activity.'))
  } else if (!lines.length) {
    lines.push(t('environmentPower.activity.none', 'Current activity: none.'))
  }
  if (activity && activity.openTerminals !== null) {
    lines.push(
      t('environmentPower.activity.terminals', 'Open terminals: {{total}}', {
        total: activity.openTerminals
      })
    )
  }
  return lines
}
