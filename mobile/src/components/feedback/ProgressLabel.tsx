import { Text } from 'react-native'
import { useSharedNowSnapshot } from '../../hooks/use-now'
import { useReducedMotionEnabled } from '../../platform/accessibility/use-reduced-motion'

const dotCount = (now: number) => Math.floor(now / 500) % 4

/** Mounted inside a Text only for a localized progress label; hidden dots reserve its full width. */
export function ProgressLabel({ label }: { label: string }) {
  const animate = useReducedMotionEnabled() === false && label.endsWith('…')
  const dots = useSharedNowSnapshot(500, dotCount, animate)
  if (!animate) {
    return <>{label}</>
  }
  return (
    <>
      {label.slice(0, -1)}
      {'...'.slice(0, dots)}
      <Text style={{ opacity: 0 }}>{'...'.slice(dots)}</Text>
    </>
  )
}
