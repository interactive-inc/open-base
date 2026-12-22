import { z } from "zod"
import { budgetMonthRules } from "@open-base/core/accounting/budget/lib/budget-month-rules"
import { budgetLineRules } from "@open-base/core/accounting/budget/lib/budget-line-rules"
import { budgetScopeRules } from "@open-base/core/accounting/budget/lib/budget-scope-rules"
import { budgetFiscalYearRules } from "@open-base/core/accounting/budget/lib/budget-fiscal-year-rules"

type BudgetFields = z.infer<typeof BudgetChangeValue.fieldsSchema>
type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  fiscal_year: { starts_month: string; ends_month: string }
  scope: { kind: "company" } | { kind: "organization"; organization_id: string }
  lines: { account_id: string; month: string; amount_yen: number }[]
  change:
    | { type: "drafted" }
    | { type: "confirmed"; application_number: number }
    | { type: "cancelled" }
  reason?: string | undefined
}>

export class BudgetChangeValue {
  readonly id
  readonly expected_revision
  readonly title
  readonly fiscal_year
  readonly scope
  readonly lines
  readonly change
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const fields = BudgetChangeValue.schema.parse(props)

    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.title = fields.title
    this.fiscal_year = fields.fiscal_year
    this.scope = fields.scope
    this.lines = fields.lines
    this.change = fields.change

    if (fields.reason !== undefined) {
      this.reason = fields.reason
    }

    Object.freeze(this)
  }

  private static readonly id = z.uuid().lowercase()
  /** 申請番号。Systemの申請と判断の番号で、承認を受けた申請だけを確定に使う。 */
  static readonly applicationNumberSchema = z.number().int().positive().max(2147483647)

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({
      type: z.literal("confirmed"),
      application_number: BudgetChangeValue.applicationNumberSchema,
    }),
    z.strictObject({ type: z.literal("cancelled") }),
  ])

  static readonly fieldsSchema = z.strictObject({
    id: BudgetChangeValue.id,
    expected_revision: z.number().int().min(0).max(2147483646),
    title: z.string().trim().min(1).max(200),
    fiscal_year: budgetFiscalYearRules.schema,
    scope: budgetScopeRules.schema,
    lines: z.array(budgetLineRules.schema).max(budgetLineRules.MAX_BUDGET_LINES),
    change: BudgetChangeValue.change,
    /** 理由。一度も確定していない予算の下書きと取消では省ける。確定と、確定した予算の補正の下書きでは省けない。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })

  /** 明細の月が年度に入り、同じ科目と月の明細が一つだけか。 */
  static isWellFormed(this: void, value: BudgetFields) {
    const months = new Set(budgetMonthRules.list(value.fiscal_year))
    const keys = value.lines.map((line) => `${line.account_id}:${line.month}`)

    return value.lines.every((line) => months.has(line.month)) && new Set(keys).size === keys.length
  }

  /**
   * 予算の一つの版。下書き（drafted）、承認を受けた確定（confirmed）、確定していない予算の取消（cancelled）を
   * `change` で区別する。補正は確定した予算に下書きの版を足し、承認を受けてから確定の版を足す。
   */
  static readonly schema = BudgetChangeValue.fieldsSchema.refine(
    BudgetChangeValue.isWellFormed,
    "invalid budget",
  )
}
