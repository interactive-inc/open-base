import { z } from "zod"
import { budgetMonthRules } from "@open-base/core/accounting/budget/lib/budget-month-rules"

export type BudgetFiscalYear = z.infer<typeof schema>

const month = z.string().regex(budgetMonthRules.BUDGET_MONTH_PATTERN)

/** 予算の年度。始まりの月から終わりの月までの1か月から12か月。登録した後は変えない。 */
const schema = z
  .strictObject({
    starts_month: month,
    ends_month: month,
  })
  .refine((year) => budgetMonthRules.list(year).length > 0, "invalid fiscal year")
export const budgetFiscalYearRules = Object.freeze({ schema })
