import { useAppStore } from '../../../store/index'
import { createWebRuntimeSessionTerminal } from '../../hosted-terminals/creation/web-runtime-terminal-creation'
import {
  beginWebRuntimeInitialTerminalBootstrap,
  endWebRuntimeInitialTerminalBootstrap,
  markWebRuntimeInitialTerminalBootstrapAwaitingMirror
} from './web-runtime-initial-terminal-bootstrap'

/** Claim per-environment/worktree bootstrap across subscription closures. Thrown/returned failures release and return false so closure-local guards can retry. Success releases if a mirrored row exists, else awaits the next accepted frame: an empty refresh may precede host publication, so immediate release risks duplicate creation. */
export async function dispatchWebRuntimeInitialTerminalBootstrap(
  environmentId: string,
  worktreeId: string
): Promise<boolean> {
  if (!beginWebRuntimeInitialTerminalBootstrap(environmentId, worktreeId)) {
    return false
  }
  let created = false
  try {
    const outcome = await createWebRuntimeSessionTerminal({
      worktreeId,
      environmentId,
      activate: true
    })
    created = outcome.status === 'created'
    return created
  } finally {
    settleWebRuntimeInitialTerminalBootstrap(environmentId, worktreeId, created)
  }
}

/** A successful create can finish before its first mirrored tab. Keep other seeders out until then. */
export function settleWebRuntimeInitialTerminalBootstrap(
  environmentId: string,
  worktreeId: string,
  created: boolean
): void {
  if (!created || Object.hasOwn(useAppStore.getState().tabsByWorktree, worktreeId)) {
    endWebRuntimeInitialTerminalBootstrap(environmentId, worktreeId)
  } else {
    markWebRuntimeInitialTerminalBootstrapAwaitingMirror(environmentId, worktreeId)
  }
}
