import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"
import { BudgetFiscalYearValue } from "@open-base/core/accounting/budget/domain/values/budget-fiscal-year.value"

type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  fiscal_year: Readonly<{ starts_month: string; ends_month: string }>
  scope: { kind: "company" } | { kind: "organization"; organization_id: string }
  lines: { account_id: string; month: string; amount_yen: number }[]
  change:
    | { type: "drafted" }
    | { type: "confirmed"; application_number: number }
    | { type: "cancelled" }
  /** 理由。一度も確定していない予算の下書きと取消では省ける。確定と、確定した予算の補正の下書きでは省けない。 */
  reason?: string | undefined
}>

/**
 * 利用者が送る予算の一つの版。下書き（drafted）、承認を受けた確定（confirmed）、確定していない予算の取消
 * （cancelled）を `change` で区別する。補正は確定した予算に下書きの版を足し、承認を受けてから確定の版を足す。
 */
export class BudgetChangeValue {
  /** 一つの予算に置ける明細の上限。明細は科目と月の組み合わせに一行。 */
  private static readonly MAX_LINES = 3000

  private static readonly schema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    title: z.string().trim().min(1).max(200),
    fiscal_year: z.object({ starts_month: z.string(), ends_month: z.string() }),
    scope: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("company") }),
      z.strictObject({ kind: z.literal("organization"), organization_id: z.uuid().lowercase() }),
    ]),
    lines: z
      .array(
        z.strictObject({
          account_id: z.uuid().lowercase(),
          month: z.string(),
          amount_yen: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        }),
      )
      .max(BudgetChangeValue.MAX_LINES),
    change: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("drafted") }),
      z.strictObject({
        type: z.literal("confirmed"),
        application_number: z.number().int().positive().max(2147483647),
      }),
      z.strictObject({ type: z.literal("cancelled") }),
    ]),
    reason: z.string().trim().min(1).max(1000).optional(),
  })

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

    if (!BudgetChangeValue.isWellFormed(fields)) {
      throw new Error("invalid budget")
    }

    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.title = fields.title
    this.fiscal_year = new BudgetFiscalYearValue(fields.fiscal_year)
    this.scope = fields.scope
    this.lines = fields.lines
    this.change = fields.change

    if (fields.reason !== undefined) {
      this.reason = fields.reason
    }

    Object.freeze(this)
  }

  /** 年度が12か月に収まり、明細の月が年度に入り、同じ科目と月の明細が一つだけか。 */
  static isWellFormed(this: void, props: Pick<Props, "fiscal_year" | "lines">) {
    if (!BudgetFiscalYearValue.isValid(props.fiscal_year)) {
      return false
    }

    const months = new Set(new BudgetFiscalYearValue(props.fiscal_year).months)
    const keys = props.lines.map((line) => `${line.account_id}:${line.month}`)

    return props.lines.every((line) => months.has(line.month)) && new Set(keys).size === keys.length
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 組織の単位を Company で確かめる版か。最初の版で今日あることを、確定の版で確定する日の版を確かめる。 */
  get requiresOrganizationUnit() {
    return (
      this.scope.kind === "organization" &&
      (this.expected_revision === 0 || this.change.type === "confirmed")
    )
  }

  /** 明細の額の合計。安全な整数を超えることがあるので bigint で返す。 */
  get total() {
    return this.lines.reduce((sum, line) => sum + BigInt(line.amount_yen), 0n)
  }

  /** 会社全体か、同じ組織の単位の予算か。 */
  hasSameScope(other: BudgetChangeValue) {
    return sameJson(this.scope, other.scope)
  }

  /** 題名、年度、組織の単位、明細が同じか。確定と取消の版は、これらを変えられない。 */
  hasSameContent(other: BudgetChangeValue) {
    return (
      this.title === other.title &&
      this.fiscal_year.equals(other.fiscal_year) &&
      this.hasSameScope(other) &&
      sameJson(this.lines, other.lines)
    )
  }
}
