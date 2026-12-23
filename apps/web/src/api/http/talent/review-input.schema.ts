import { z } from "zod"
import { zApplicationWorkflow } from "@open-base/core/company/organization/lib/company-procedure-workflow"

const defaultWorkflow: z.input<typeof zApplicationWorkflow> = {
  version: 1,
  steps: [
    {
      key: "manager",
      name: "上長確認",
      approvers: [{ type: "direct_manager" }],
      rejection_behavior: "return",
    },
  ],
}

const evaluationPolicySchema = z.strictObject({
  version: z.literal(1),
  scale: z
    .array(
      z.strictObject({
        value: z.number().int().min(0).max(100),
        label: z.string().trim().min(1).max(200),
      }),
    )
    .min(2)
    .max(20),
  sections: z
    .array(
      z.strictObject({
        key: z.string().regex(/^[a-z][a-z0-9_-]{0,49}$/),
        name: z.string().trim().min(1).max(200),
        weight: z.number().int().min(1).max(100),
      }),
    )
    .min(1)
    .max(10),
})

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
  goal_id: z.uuid(),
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

export const createReviewCycleSchema = z.strictObject({
  id: z.uuid().lowercase(),
  name: z.string().trim().min(1).max(200),
  starts_on: z.iso.date(),
  ends_on: z.iso.date(),
  evaluation_policy: evaluationPolicySchema.optional(),
  reason: z.string().trim().min(1).max(3000),
  goal_workflow: zApplicationWorkflow.prefault(defaultWorkflow),
  evaluation_workflow: zApplicationWorkflow.prefault(defaultWorkflow),
})
export const createReviewSheetSchema = z.strictObject({
  id: z.uuid().lowercase(),
  cycle_id: z.uuid(),
  goals: z.array(goalSchema).max(20),
  reason: z.string().trim().min(1).max(3000),
})
export const cycleParams = z.strictObject({ cycle: z.uuid() })
export const sheetParams = z.strictObject({ sheet: z.uuid() })
export const reviewPaginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
})
