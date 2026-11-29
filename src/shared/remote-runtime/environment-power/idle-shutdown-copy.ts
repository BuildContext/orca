// @protected-copy scope=file
type Translate = (
  key: string,
  fallback: string,
  options?: Record<string, string | number>
) => string

export function idleShutdownText(
  t: Translate,
  text: 'title' | 'minutes' | 'warning' | 'reset' | 'unscheduled'
): string {
  switch (text) {
    case 'title':
      return t('environmentPower.idleShutdown.title', 'Shut down when idle')
    case 'minutes':
      return t('environmentPower.idleShutdown.minutes', 'Minutes of inactivity')
    case 'warning':
      return t(
        'environmentPower.idleShutdown.warning',
        'While Orca is open on this computer, it can stop the server without asking. Idle terminal sessions will be interrupted. This does not change your cloud provider’s shutdown schedule.'
      )
    case 'reset':
      return t('environmentPower.idleShutdown.reset', 'Reset timer')
    case 'unscheduled':
      return t('environmentPower.idleShutdown.unscheduled', 'No idle shutdown scheduled')
  }
}

export function idleShutdownDeadline(t: Translate, time: string): string {
  return t('environmentPower.idleShutdown.deadline', 'Idle shutdown scheduled for {{time}}', {
    time
  })
}

export function idleShutdownInterval(t: Translate, minutes: number): string {
  return t('environmentPower.idleShutdown.interval', 'After {{minutes}} min of inactivity', {
    minutes
  })
}
