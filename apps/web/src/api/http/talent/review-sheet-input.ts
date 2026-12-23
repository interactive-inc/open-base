import { z } from "zod"

const goalSchema = z.strictObject({
  id: z.uuid().lowercase(),
  title: z.string().trim().min(1).max(500),
  success_criteria: z.string().trim().min(1).max(3000),
  weight: z.number().int().min(1).max(100),
  section_key: z
    .string()
    .regex(/^[a-z][a-z0-9_-]{0,49}$/)
    .default("mbo"),
})

export const createReviewSheetSchema = z.strictObject({
  id: z.uuid().lowercase(),
  cycle_id: z.uuid().lowercase(),
  goals: z.array(goalSchema).max(20),
  reason: z.string().trim().min(1).max(3000),
})
