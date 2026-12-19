import { z } from "zod"
import { workingConditionsSchema } from "@open-base/core/talent/recruitment/domain/working-conditions"

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("opened") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("closed") }),
  z.strictObject({ type: z.literal("reopened") }),
])

const STATUS_BY_CHANGE = {
  opened: ["open"],
  revised: ["open"],
  corrected: ["open", "closed"],
  closed: ["closed"],
  reopened: ["open"],
} as const

/**
 * 求人の一つの版。明示する労働条件、選考の段階、選考に関わる従業員、選考を終えてから
 * 候補者の情報を消去するまでの日数を持つ。
 */
export const postingCommandSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: z.string().trim().min(1).max(200),
    conditions: workingConditionsSchema,
    stages: z.array(z.string().trim().min(1).max(100)).min(1).max(10),
    selectors: z.array(z.uuid().lowercase()).min(1).max(50),
    retention_days: z.number().int().min(1).max(3650),
    status: z.enum(["open", "closed"]),
    change,
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(
    (posting) =>
      new Set(posting.stages).size === posting.stages.length &&
      new Set(posting.selectors).size === posting.selectors.length &&
      (STATUS_BY_CHANGE[posting.change.type] as readonly string[]).includes(posting.status),
    "inconsistent posting",
  )
export type PostingCommand = z.infer<typeof postingCommandSchema>
