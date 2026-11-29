import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

/** Names and counts only. Terminal output, prompts and automation definitions stay on the desktop. */
export const EnvironmentPowerStopInspectionSchema = lazyZodSchema(() =>
  z.object({
    starting: z.boolean(),
    verified: z.boolean(),
    agents: z.array(z.string()),
    bots: z.array(z.string()),
    openTerminals: z.number().int().nonnegative().nullable()
  })
)
export type EnvironmentPowerStopInspection = z.infer<typeof EnvironmentPowerStopInspectionSchema>
