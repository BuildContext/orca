import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const EnvironmentPowerWakeParams = lazyZodSchema(() =>
  z.strictObject({
    environment: z.string().min(1),
    intent: z.enum(['open', 'start']),
    waitMs: z.number().int().nonnegative().optional()
  })
)

export const EnvironmentPowerStopParams = lazyZodSchema(() =>
  z.strictObject({ environment: z.string().min(1), acknowledgeAllWorkspaces: z.literal(true) })
)

export const EnvironmentPowerStatusParams = lazyZodSchema(() =>
  z.strictObject({ environment: z.string().min(1), check: z.boolean().optional() })
)
