import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const EnvironmentPowerWakeParams = lazyZodSchema(() =>
  z.strictObject({
    environment: z.string().min(1),
    intent: z.enum(['open', 'start']),
    waitMs: z.number().int().min(0).max(300_000).optional()
  })
)

export const EnvironmentPowerStopParams = lazyZodSchema(() =>
  z.union([
    z.strictObject({ environment: z.string().min(1), inspectOnly: z.literal(true) }),
    z.strictObject({
      environment: z.string().min(1),
      acknowledgeAllWorkspaces: z.literal(true),
      waitMs: z.number().int().min(0).max(300_000).optional()
    })
  ])
)

export const EnvironmentPowerStatusParams = lazyZodSchema(() =>
  z.strictObject({ environment: z.string().min(1), check: z.boolean().optional() })
)
