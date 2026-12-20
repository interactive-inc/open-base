import { z } from "zod"
import {
  BUDGET_MONTH_PATTERN,
  budgetMonths,
} from "@open-base/core/accounting/budget/domain/values/budget-month.value"

const id = z.uuid().lowercase()
const month = z.string().regex(BUDGET_MONTH_PATTERN)

/** 一つの予算に置ける明細の上限。明細は科目と月の組み合わせに一行。 */
export const MAX_BUDGET_LINES = 3000

/** 円の整数。浮動小数点の端数を持たない。 */
export const budgetYenSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

/** 申請番号。Systemの申請と判断の番号で、承認を受けた申請だけを確定に使う。 */
export const budgetApplicationNumberSchema = z.number().int().positive().max(2147483647)

/** 予算の年度。始まりの月から終わりの月までの1か月から12か月。登録した後は変えない。 */
export const budgetFiscalYearSchema = z
  .strictObject({ starts_month: month, ends_month: month })
  .refine((year) => budgetMonths(year).length > 0, "invalid fiscal year")
export type BudgetFiscalYear = z.infer<typeof budgetFiscalYearSchema>

/**
 * 予算の組織の単位。会社全体か、Companyの組織の単位。登録した後は変えない。組織の単位は最初の版と確定の版で
 * Companyの公開操作で今日あることを確かめ、確定の版にその日の組織の単位の版を固定する。
 */
export const budgetScopeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("company") }),
  z.strictObject({ kind: z.literal("organization"), organization_id: id }),
])
export type BudgetScope = z.infer<typeof budgetScopeSchema>

/** 勘定科目と月ごとの予算の額。科目は仕訳と帳簿の勘定科目の識別子。 */
export const budgetLineSchema = z.strictObject({
  account_id: id,
  month,
  amount_yen: budgetYenSchema,
})
export type BudgetLine = z.infer<typeof budgetLineSchema>

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({
    type: z.literal("confirmed"),
    application_number: budgetApplicationNumberSchema,
  }),
  z.strictObject({ type: z.literal("cancelled") }),
])

export const budgetFieldsSchema = z.strictObject({
  id,
  expected_revision: z.number().int().min(0).max(2147483646),
  title: z.string().trim().min(1).max(200),
  fiscal_year: budgetFiscalYearSchema,
  scope: budgetScopeSchema,
  lines: z.array(budgetLineSchema).max(MAX_BUDGET_LINES),
  change,
  /** 理由。一度も確定していない予算の下書きと取消では省ける。確定と、確定した予算の補正の下書きでは省けない。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})
type BudgetFields = z.infer<typeof budgetFieldsSchema>

/** 明細の月が年度に入り、同じ科目と月の明細が一つだけか。 */
export function isWellFormedBudget(value: BudgetFields) {
  const months = new Set(budgetMonths(value.fiscal_year))
  const keys = value.lines.map((line) => `${line.account_id}:${line.month}`)
  return value.lines.every((line) => months.has(line.month)) && new Set(keys).size === keys.length
}

/**
 * 予算の一つの版。下書き（drafted）、承認を受けた確定（confirmed）、確定していない予算の取消（cancelled）を
 * `change` で区別する。補正は確定した予算に下書きの版を足し、承認を受けてから確定の版を足す。
 */
export const budgetCommandSchema = budgetFieldsSchema.refine(isWellFormedBudget, "invalid budget")
export type BudgetCommand = z.infer<typeof budgetCommandSchema>
