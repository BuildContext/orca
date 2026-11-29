import { z } from 'zod'
import { hasAutomationSchedule } from '../../../../shared/automation-event-triggers'
import type { EnvironmentPowerStopInspection } from '../../../../shared/remote-runtime/environment-power/environment-power-stop-inspection'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import { SERVER_WORKTREE_LIMIT } from '../../../runtime/mobile-desktop-relay/server-worktree-fetch'
import { callRuntimeEnvironment } from '../requests/runtime-environment-transport-routing'
import { getRuntimeEnvironmentRegistryRoot } from '../catalog/runtime-environment-registry-root'
import { reloadEnvironmentPower, requireStopEntry } from './runtime-environment-power-ports'
import type { DesktopPowerActionTrigger } from '../../../../shared/remote-runtime/environment-power/runtime-environment-power-ipc'
import type { EnvironmentPowerSource } from '../../../runtime/hosts/server-power/environment-power-controller-registry'
import { RemoteRuntimeClientError } from '../../../../shared/remote-runtime/remote-runtime-client-error'
import { isRuntimeHostPowerHeld } from '../../../../shared/remote-runtime/host-status/runtime-host-power'
import { isRuntimeEnvironmentManuallyDisconnected } from '../connectivity/runtime-environment-manual-disconnect'

export type CachedPowerActivityRows = { current: boolean; rows: readonly unknown[] }

const rowSchema = lazyZodSchema(() =>
  z.object({
    displayName: z.string(),
    liveTerminalCount: z.number().int().nonnegative(),
    unverifiableTerminalCount: z.number().optional(),
    bot: z.string().optional(),
    agents: z.array(
      z.object({
        state: z.string(),
        paneKey: z.string(),
        conversationName: z.string().nullish(),
        displayName: z.string().nullish(),
        agentType: z.string().nullish(),
        interrupted: z.boolean().optional(),
        restoredUnconfirmed: z.boolean().optional(),
        children: z
          .array(
            z.object({
              id: z.string(),
              name: z.string().optional(),
              state: z.string(),
              membership: z.string()
            })
          )
          .optional()
      })
    )
  })
)
const worktrees = lazyZodSchema(() =>
  z.object({ worktrees: z.array(z.unknown()), truncated: z.boolean() })
)
const automations = lazyZodSchema(() =>
  z.object({
    automations: z.array(
      z.object({
        id: z.string(),
        enabled: z.boolean(),
        dtstart: z.number(),
        bot: z.object({ botId: z.string() }).nullish(),
        once: z.object({ by: z.number().optional() }).optional()
      })
    ),
    firedWaits: z.array(z.string()).optional()
  })
)
const botNames = lazyZodSchema(() =>
  z.object({ bots: z.array(z.object({ id: z.string(), name: z.string() })) })
)
const active = ['working', 'monitoring', 'waiting', 'blocked']

export async function readStopActivity(
  environmentId: string,
  pairingRevision: number,
  cached: CachedPowerActivityRows | null,
  mayRead: boolean
): Promise<Omit<EnvironmentPowerStopInspection, 'starting'>> {
  const query = async (method: string, params: unknown) => {
    if (!mayRead) {
      return null
    }
    const reply = await callRuntimeEnvironment(
      getRuntimeEnvironmentRegistryRoot(),
      environmentId,
      method,
      params,
      5000,
      pairingRevision,
      undefined,
      { background: true }
    ).catch(() => null)
    return reply?.ok ? reply.result : null
  }
  const [fresh, schedules] = await Promise.all([
    !cached?.current && mayRead
      ? query('worktree.ps', {
          limit: SERVER_WORKTREE_LIMIT,
          supportsWorktreeVisibilitySourceDefaults: true
        }).then((raw) => worktrees.safeParse(raw).data)
      : null,
    query('automation.list', null).then((raw) => automations.safeParse(raw).data)
  ])
  const rows = fresh?.worktrees ?? cached?.rows
  let verified = Boolean(
    mayRead &&
    (fresh ? !fresh.truncated : cached?.current && cached.rows.length < SERVER_WORKTREE_LIMIT) &&
    schedules
  )
  let openTerminals = rows ? 0 : null
  const agents: string[] = []
  const bots = new Set<string>()
  for (const raw of rows ?? []) {
    const row = rowSchema.safeParse(raw).data
    if (!row) {
      verified = false
      continue
    }
    openTerminals = (openTerminals ?? 0) + row.liveTerminalCount
    if (row.unverifiableTerminalCount !== 0) {
      verified = false
    }
    const initial = agents.length
    for (const agent of row.agents) {
      if (agent.restoredUnconfirmed) {
        verified = false
        continue
      }
      if (!agent.interrupted && active.includes(agent.state)) {
        agents.push(
          `${row.displayName}: ${agent.conversationName || agent.displayName || agent.agentType || agent.paneKey}`
        )
      }
      for (const child of agent.children ?? []) {
        if (child.membership === 'live' && active.includes(child.state)) {
          agents.push(`${row.displayName}: ${child.name || child.id}`)
        }
        if (child.membership === 'live' && child.state === 'unverifiable') {
          verified = false
        }
      }
    }
    if (row.bot && agents.length !== initial) {
      bots.add(row.bot)
    }
  }
  const scheduledIds = new Set(
    schedules?.automations.flatMap((a) =>
      a.enabled &&
      a.bot &&
      (hasAutomationSchedule(a) ||
        (a.once?.by !== undefined && !schedules.firedWaits?.includes(a.id)))
        ? [a.bot.botId]
        : []
    )
  )
  if (scheduledIds.size) {
    const list = botNames.safeParse(await query('bots.list', null)).data
    const names = new Map(list?.bots.map((bot) => [bot.id, bot.name]))
    for (const id of scheduledIds) {
      bots.add(names.get(id) ?? id)
    }
    verified &&= Boolean(list)
  }
  return { agents, bots: [...bots], openTerminals, verified }
}
export async function inspectEnvironmentPowerStop(
  id: string,
  source: EnvironmentPowerSource | DesktopPowerActionTrigger,
  rows: (id: string, revision: number) => CachedPowerActivityRows | null
) {
  await reloadEnvironmentPower(id)
  const entry = requireStopEntry(id, source)
  const before = entry.controller.read().phase
  const power = await entry.controller.check(source)
  const activity = await readStopActivity(
    id,
    entry.pairingRevision,
    rows(id, entry.pairingRevision),
    !isRuntimeHostPowerHeld(power.phase) && !isRuntimeEnvironmentManuallyDisconnected(id)
  )
  await reloadEnvironmentPower(id)
  if (requireStopEntry(id, source) !== entry) {
    throw new RemoteRuntimeClientError(
      'invalid_argument',
      'The server power configuration changed.'
    )
  }
  return {
    starting:
      before === 'starting' ||
      before === 'waiting-for-server' ||
      power.phase === 'starting' ||
      power.phase === 'waiting-for-server',
    ...activity
  }
}
