import { z } from "zod"
import { RevenueScheduleChangeValue } from "@open-base/core/accounting/revenue/domain/values/revenue-schedule-change.value"

const id = z.uuid().lowercase()
const text = z.string().trim().min(1).max(200)

/** 売上の計上の一つの版。元の記録と、計上した日は、無ければ null で渡す。 */
export const revenueScheduleInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    /** 元の受注の明細、案件、契約。最初の版から変えない。 */
    basis: z
      .discriminatedUnion("type", [
        z.strictObject({
          type: z.literal("order"),
          id,
          /** 受注の明細の番号。1から数える。 */
          line_number: z.number().int().min(1),
        }),
        z.strictObject({ type: z.enum(["project", "contract"]), id }),
      ])
      .nullable(),
    counterparty: z.strictObject({
      id,
      revision: z.number().int().min(1).max(2147483647),
      name: text,
    }),
    currency: z.string().regex(/^[A-Z]{3}$/),
    /** 額が税抜（exclusive）か税込（inclusive）か。 */
    price_basis: z.enum(["exclusive", "inclusive"]),
    /** 売上にする総額。月の額の合計は、これを超えない。 */
    total_minor: z.number().int().nonnegative(),
    lines: z.array(
      z.strictObject({
        /** 売上にする月。同じ月は一つの行にする。 */
        month: z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/),
        /** 通貨の最小の単位の額。計上した月の額を後の月で減らすときは、負の額にする。 */
        amount_minor: z.number().int(),
        status: z.enum(["planned", "recorded"]),
        /** 計上した日。計上済みの月だけに付ける。 */
        recorded_on: z.iso.date().nullable(),
      }),
    ),
    /** 予定を立てた、直した、計上した、予定に戻した、のどれか。 */
    change: z.strictObject({ type: z.enum(["planned", "revised", "recorded", "reopened"]) }),
    /** この版を足した理由。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(RevenueScheduleChangeValue.isConsistent, "inconsistent revenue schedule")
