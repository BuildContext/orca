import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import {
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { hostScopeCensusIsComplete } from '../../../../shared/execution-host/runtime-listing-host-scope'
import type { IdleInputStamps } from '../../../runtime/hosts/server-power/server-idle-shutdown'
import { mapWithConcurrencyUntilFailure } from '../../../../shared/concurrency/map-with-concurrency'
import { environmentActivityQuery } from './runtime-environment-activity-query'
import { readStopActivity } from './runtime-environment-stop-activity'

const hostId = lazyZodSchema(() =>
  z.custom<ExecutionHostId>((id) => typeof id === 'string' && !!parseExecutionHostId(id))
)
const terminals = lazyZodSchema(() =>
  z.object({
    truncated: z.literal(false),
    totalCount: z.number().int().nonnegative(),
    livePtyCount: z.number().int().nonnegative(),
    inputRevision: z.number().int().nonnegative(),
    hostScope: z.object({ hostIds: z.array(hostId), omittedHostIds: z.array(hostId) }),
    terminals: z.array(
      z.object({
        handle: z.string().min(1),
        ptyId: z.string().min(1),
        incarnationId: z.string().min(1),
        connected: z.literal(true),
        attention: z.object({ lastInputAt: z.number().finite().nullable() })
      })
    )
  })
)
const shell = lazyZodSchema(() =>
  z.object({
    process: z.object({
      idleShellProven: z.literal(true),
      hasChildProcesses: z.literal(false),
      foregroundProcessEvidence: z.object({ ptyId: z.string(), ptyIncarnationId: z.string() })
    })
  })
)

/** Both inventories are fresh: neither a missing host nor an uninspectable terminal is idle. */
export async function readEnvironmentIdleInputs(
  id: string,
  revision: number,
  runtimeId: string,
  signal: AbortSignal
): Promise<IdleInputStamps | null> {
  const query = environmentActivityQuery(id, revision, signal, runtimeId)
  const activity = await readStopActivity(query, null, true)
  if (!activity.verified || activity.agents.length || activity.bots.length || signal.aborted) {
    return null
  }
  const listed = terminals.safeParse(
    await query('terminal.list', {
      limit: 10_000,
      includeVisualLayouts: false,
      includePreview: false,
      includeAttention: true,
      requireFreshPtyLiveness: true
    })
  ).data
  if (
    !listed ||
    listed.livePtyCount !== listed.totalCount ||
    listed.totalCount !== listed.terminals.length ||
    listed.totalCount !== activity.openTerminals ||
    !listed.hostScope.hostIds.includes('local') ||
    !hostScopeCensusIsComplete(listed.hostScope)
  ) {
    return null
  }
  if (new Set(listed.terminals.map((row) => row.ptyId)).size !== listed.livePtyCount) {
    return null
  }
  // No PTY has the empty incarnation; this stamp also covers input on PTYs that exited between samples.
  const inputs = new Map<string, number | null>([['', listed.inputRevision]])
  await mapWithConcurrencyUntilFailure(listed.terminals, 4, async (terminal) => {
    signal.throwIfAborted()
    const result = shell.safeParse(
      await query('terminal.inspectProcess', {
        terminal: terminal.handle,
        expectedIncarnationId: terminal.incarnationId,
        scanChildProcesses: true
      })
    ).data
    const proof = result?.process.foregroundProcessEvidence
    if (
      !proof ||
      proof.ptyId !== terminal.handle ||
      proof.ptyIncarnationId !== terminal.incarnationId ||
      inputs.has(terminal.incarnationId)
    ) {
      throw new Error('No idle shell proof')
    }
    inputs.set(terminal.incarnationId, terminal.attention.lastInputAt)
  })
  return inputs
}
