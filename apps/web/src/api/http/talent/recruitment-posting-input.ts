import { z } from "zod"
import { PostingChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/posting-change.value"
import { workingConditionsInputSchema } from "@/api/http/talent/working-conditions-input"

const changeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("opened") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("closed") }),
  z.strictObject({ type: z.literal("reopened") }),
])

/** 求人の版を足す依頼。 */
export const recruitmentPostingInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: z.string().trim().min(1).max(200),
    conditions: workingConditionsInputSchema,
    stages: z.array(z.string().trim().min(1).max(100)).min(1).max(10),
    selectors: z
      .array(z.string().regex(/^\S{1,128}$/))
      .min(1)
      .max(50),
    retention_days: z.number().int().min(1).max(3650),
    status: z.enum(["open", "closed"]),
    change: changeSchema,
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(PostingChangeValue.isConsistent, "inconsistent posting")
