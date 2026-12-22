import { z } from "zod"
import { budgetLineRules } from "@open-base/core/accounting/budget/lib/budget-line-rules"
import { budgetScopeRules } from "@open-base/core/accounting/budget/lib/budget-scope-rules"
import { budgetFiscalYearRules } from "@open-base/core/accounting/budget/lib/budget-fiscal-year-rules"
import { BudgetChangeValue } from "@open-base/core/accounting/budget/domain/values/budget-change.value"

const id = z.uuid().lowercase()

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({
    type: z.literal("confirmed"),
    application_number: BudgetChangeValue.applicationNumberSchema,
  }),
  z.strictObject({ type: z.literal("cancelled") }),
])

export const budgetInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    title: z.string().trim().min(1).max(200),
    fiscal_year: budgetFiscalYearRules.schema,
    scope: budgetScopeRules.schema,
    lines: z.array(budgetLineRules.schema).max(budgetLineRules.MAX_BUDGET_LINES),
    change,
    /** 理由。一度も確定していない予算の下書きと取消では省ける。確定と、確定した予算の補正の下書きでは省けない。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })
  .refine(BudgetChangeValue.isWellFormed, "invalid budget")
