import { z } from 'zod'
import { hasAutomationSchedule } from '../../../../shared/automation-event-triggers'
import type { EnvironmentPowerStopInspection } from '../../../../shared/remote-runtime/environment-power/environment-power-stop-inspection'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import { SERVER_WORKTREE_LIMIT } from '../../../runtime/mobile-desktop-relay/server-worktree-fetch'
import type { ActivityQuery } from './runtime-environment-activity-query'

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
        subagentObservation: z.string().optional(),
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
  z.object({
    worktrees: z.array(z.unknown()),
    truncated: z.boolean(),
    agentCensusComplete: z.boolean().optional(),
    totalCount: z.number().int().nonnegative().optional()
  })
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
  query: ActivityQuery,
  cached: CachedPowerActivityRows | null,
  requireCensus = false
): Promise<Omit<EnvironmentPowerStopInspection, 'starting'>> {
  const [fresh, schedules] = await Promise.all([
    !cached?.current
      ? query('worktree.ps', {
          limit: SERVER_WORKTREE_LIMIT,
          ...(requireCensus ? { includeAgentCensus: true } : {}),
          supportsWorktreeVisibilitySourceDefaults: true
        }).then((raw) => worktrees.safeParse(raw).data)
      : null,
    query('automation.list', null).then((raw) => automations.safeParse(raw).data)
  ])
  const rows = fresh?.worktrees ?? cached?.rows
  let verified = Boolean(
    (!requireCensus ||
      (fresh?.agentCensusComplete === true && fresh.totalCount === rows?.length)) &&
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
      if (
        requireCensus &&
        (agent.subagentObservation === 'unverifiable' ||
          (!active.includes(agent.state) && agent.state !== 'done'))
      ) {
        verified = false
      }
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
        if (
          requireCensus &&
          ((child.membership !== 'settled' && child.membership !== 'live') ||
            (child.membership === 'live' &&
              !active.includes(child.state) &&
              child.state !== 'done' &&
              child.state !== 'idle'))
        ) {
          verified = false
        }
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
