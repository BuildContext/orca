import { useSyncExternalStore } from 'react'

export type WorkspacePowerPrompt = {
  workspaceId: string
  environmentId: string
  pairingRevision: number
}
let prompt: WorkspacePowerPrompt | null = null
const listeners = new Set<() => void>()

export function setWorkspacePowerPrompt(next: WorkspacePowerPrompt | null): void {
  if (prompt === next) {
    return
  }
  prompt = next
  for (const listener of listeners) {
    listener()
  }
}

export function takeWorkspacePowerPrompt(expected: WorkspacePowerPrompt): boolean {
  if (prompt !== expected) {
    return false
  }
  setWorkspacePowerPrompt(null)
  return true
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function useWorkspacePowerPrompt() {
  return useSyncExternalStore(subscribe, () => prompt)
}
