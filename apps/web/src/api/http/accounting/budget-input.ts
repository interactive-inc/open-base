import { z } from "zod"
import { BudgetChangeValue } from "@open-base/core/accounting/budget/domain/values/budget-change.value"

const id = z.uuid().lowercase()
const month = z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)

export const budgetInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    title: z.string().trim().min(1).max(200),
    fiscal_year: z.strictObject({ starts_month: month, ends_month: month }),
    scope: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("company") }),
      z.strictObject({ kind: z.literal("organization"), organization_id: id }),
    ]),
    lines: z
      .array(
        z.strictObject({
          account_id: id,
          month,
          /** 円の整数。浮動小数点の端数を持たない。 */
          amount_yen: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        }),
      )
      .max(3000),
    change: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("drafted") }),
      z.strictObject({
        type: z.literal("confirmed"),
        application_number: z.number().int().positive().max(2147483647),
      }),
      z.strictObject({ type: z.literal("cancelled") }),
    ]),
    /** 理由。一度も確定していない予算の下書きと取消では省ける。確定と、確定した予算の補正の下書きでは省けない。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })
  .refine(BudgetChangeValue.isWellFormed, "invalid budget")
