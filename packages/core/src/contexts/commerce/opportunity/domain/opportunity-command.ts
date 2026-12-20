import { z } from "zod"

export const opportunityCommandSchema = z
  .strictObject({
    id: z.uuid(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: z.string().trim().min(1).max(200),
    customer_id: z.uuid().nullable(),
    stage: z.enum(["lead", "qualified", "negotiating", "lost", "cancelled"]),
    expected_close_on: z.iso.date().nullable(),
    /** 見込みの金額。円の整数。未定なら null。営業目標の見込みは、この額に段階ごとの確度を掛けて数える。 */
    amount_yen: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER)
      .nullable()
      .default(null),
    loss_reason: z.string().trim().min(1).max(1000).optional(),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine(
    (item) => (item.stage === "lost") === (item.loss_reason !== undefined),
    "provide a loss reason only when lost",
  )
  .refine(
    (item) => item.customer_id !== null || !["qualified", "negotiating"].includes(item.stage),
    "a qualified opportunity requires a customer",
  )
export type OpportunityCommand = z.infer<typeof opportunityCommandSchema>
