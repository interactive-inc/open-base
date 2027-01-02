import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const line = z.strictObject({
  category: z.enum([
    "standard",
    "reduced_food",
    "reduced_newspaper",
    "exempt",
    "out_of_scope",
    "zero_rated",
  ]),
  amount_minor: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
  taxed_on: date,
  date_basis: z.enum(["delivery", "service_completion", "original_sale"]),
  transitional: z
    .discriminatedUnion("type", [
      z.strictObject({ type: z.literal("subscription"), concluded_on: date, received_on: date }),
      z.strictObject({
        type: z.literal("mail_order"),
        prepared_on: date.optional(),
        preparation_evidence: z.string().trim().min(1).max(40).optional(),
        presented_on: date,
        presentation_evidence: z.string().trim().min(1).max(40).optional(),
        applied_on: date,
      }),
    ])
    .nullable(),
})

/** 一枚の請求書の税額を計算する入力。端数処理を省くと、自社の登録情報に記録した端数処理を使う。 */
export const taxCalculationInputSchema = z.strictObject({
  currency: z.literal("JPY"),
  price_basis: z.enum(["exclusive", "inclusive"]),
  rounding: z.enum(["floor", "ceil", "half_up"]).optional(),
  lines: z.array(line).min(1),
})
