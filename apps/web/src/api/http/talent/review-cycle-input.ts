import { z } from "zod"
import { zApplicationWorkflow } from "@/api/http/application-templates/application-workflow.schema"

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

export const createReviewCycleSchema = z.strictObject({
  id: z.uuid().lowercase(),
  name: z.string().trim().min(1).max(200),
  starts_on: z.iso.date(),
  ends_on: z.iso.date(),
  target_employee_ids: z
    .array(z.string().regex(/^\S{1,128}$/))
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length)
    .optional(),
  evaluation_policy: evaluationPolicySchema.optional(),
  reason: z.string().trim().min(1).max(3000),
  goal_workflow: zApplicationWorkflow.prefault(defaultWorkflow),
  evaluation_workflow: zApplicationWorkflow.prefault(defaultWorkflow),
})
