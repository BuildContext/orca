import { useCallback, useState } from 'react'
import type { MobileRelayHost } from '../../../../src/shared/remote-runtime/relay/mobile-relay-hosts-contract'

type Prompt = { host: MobileRelayHost; yes: () => void; no: () => void }

export function useConfirmWorkspaceWake() {
  const [wakePrompt, setPrompt] = useState<Prompt | null>(null)
  const confirmWake = useCallback((host: MobileRelayHost, signal: AbortSignal) => {
    if (signal.aborted) {
      return Promise.resolve(false)
    }
    const answer = Promise.withResolvers<boolean>()
    const settle = (approved: boolean) => {
      signal.removeEventListener('abort', prompt.no)
      setPrompt((current) => (current === prompt ? null : current))
      answer.resolve(approved)
    }
    const prompt = { host, yes: () => settle(true), no: () => settle(false) }
    signal.addEventListener('abort', prompt.no, { once: true })
    setPrompt(prompt)
    return answer.promise
  }, [])
  return { wakePrompt, confirmWake }
}
