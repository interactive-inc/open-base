import { z } from "zod"
import { budgetMonthRules } from "@open-base/core/accounting/budget/lib/budget-month-rules"

export type BudgetLine = z.infer<typeof schema>

const id = z.uuid().lowercase()

const month = z.string().regex(budgetMonthRules.BUDGET_MONTH_PATTERN)

/** 一つの予算に置ける明細の上限。明細は科目と月の組み合わせに一行。 */
const MAX_BUDGET_LINES = 3000

/** 円の整数。浮動小数点の端数を持たない。 */
const yenSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

/** 勘定科目と月ごとの予算の額。科目は仕訳と帳簿の勘定科目の識別子。 */
const schema = z.strictObject({
  account_id: id,
  month: month,
  amount_yen: yenSchema,
})
export const budgetLineRules = Object.freeze({ MAX_BUDGET_LINES, yenSchema, schema })
