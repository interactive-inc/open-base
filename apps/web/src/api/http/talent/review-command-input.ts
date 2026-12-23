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

const assessmentSchema = z.strictObject({
  goal_id: z.uuid().lowercase(),
  score: z.number().int().min(0).max(100),
  comment: z.string().trim().min(1).max(3000),
})

const reviewCommandBase = {
  expected_revision: z.number().int().positive(),
  reason: z.string().trim().min(1).max(3000),
}

/** 評価シートを変える依頼。 */
export const reviewCommandSchema = z.discriminatedUnion("operation", [
  z.strictObject({
    ...reviewCommandBase,
    operation: z.literal("revise_goals"),
    goals: z.array(goalSchema).min(1).max(20),
  }),
  z.strictObject({
    ...reviewCommandBase,
    operation: z.literal("self_evaluate"),
    assessments: z
      .array(assessmentSchema.extend({ actual: z.string().trim().min(1).max(3000) }))
      .min(1)
      .max(20),
  }),
  z.strictObject({ ...reviewCommandBase, operation: z.literal("reopen_goals") }),
  z.strictObject({ ...reviewCommandBase, operation: z.literal("submit_goals") }),
  z.strictObject({ ...reviewCommandBase, operation: z.literal("submit_evaluation") }),
  z.strictObject({ ...reviewCommandBase, operation: z.literal("cancel") }),
  z.strictObject({
    ...reviewCommandBase,
    operation: z.literal("decide"),
    action: z.enum(["approve", "reject", "return"]),
    target: z.strictObject({
      proposal_version: z.number().int().positive(),
      proposal_digest: z.string().regex(/^[0-9a-f]{64}$/),
      task_key: z.string().min(1).max(100),
      task_round: z.number().int().positive(),
    }),
    assessments: z.array(assessmentSchema).min(1).max(20).optional(),
  }),
])
