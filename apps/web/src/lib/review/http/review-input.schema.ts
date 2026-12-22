import { z } from "zod"
import { zApplicationWorkflow } from "@open-base/core/company/organization/lib/company-procedure-workflow"
import { goalSchema } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import { ReviewEvaluationPolicyValue } from "@open-base/core/talent/review/domain/values/review-evaluation-policy.value"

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
export const createReviewCycleSchema = z.strictObject({
  id: z.uuid().lowercase(),
  name: z.string().trim().min(1).max(200),
  starts_on: z.iso.date(),
  ends_on: z.iso.date(),
  evaluation_policy: ReviewEvaluationPolicyValue.schema.optional(),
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
