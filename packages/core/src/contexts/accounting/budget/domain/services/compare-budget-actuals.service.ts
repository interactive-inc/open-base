import type { BudgetSnapshot } from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import { budgetMonthRules } from "@open-base/core/accounting/budget/lib/budget-month-rules"

/** 予算の科目の、読んだ時点の最新の版。合成側が仕訳と帳簿の公開操作から渡す。 */
export type BudgetJournalAccount = Readonly<{
  id: string
  revision: number
  code: string
  name: string
  /** 残高を持つ側。資産と費用は借方、負債、純資産、収益は貸方。 */
  normal_side: "debit" | "credit"
  status: "active" | "voided"
}>

/** 科目と月ごとの、計上した仕訳の明細の借方と貸方の合計。円の整数。 */
export type BudgetJournalTotal = Readonly<{
  account_id: string
  month: string
  debit_yen: number
  credit_yen: number
}>

/** 合成側が仕訳と帳簿の公開操作で一度に読む実績の元。 */
export type BudgetJournalFacts = Readonly<{
  accounts: readonly BudgetJournalAccount[]
  /** 年度の月のうち、読んだ時点で締めてある月。 */
  closed_months: readonly string[]
  totals: readonly BudgetJournalTotal[]
  /** 読んだ時点で最後に計上した仕訳の番号。計上が一件も無ければ null。 */
  last_posting_number: number | null
}>

export type BudgetVarianceInput = Readonly<{
  budget: Readonly<{ revision: number; snapshot: BudgetSnapshot }>
  journal: BudgetJournalFacts
  /** 仕訳を読んだ時刻。 */
  asOf: string
}>

export type BudgetVarianceFailure =
  | "budget_not_confirmed"
  | "budget_actuals_unattributed"
  | "budget_account_unavailable"
  | "budget_amount_out_of_range"

export type BudgetVariance = Exclude<
  ReturnType<CompareBudgetActualsService["compareBudgetActuals"]>,
  string
>

export class CompareBudgetActualsService {
  private static readonly LIMIT = BigInt(Number.MAX_SAFE_INTEGER)
  private static readonly safe = (value: bigint) =>
    value > CompareBudgetActualsService.LIMIT || value < -CompareBudgetActualsService.LIMIT
      ? null
      : Number(value)

  /**
   * 確定した予算の版と、締めた月の計上した仕訳の実績を比べる。実績は科目が残高を持つ側の、その月の増減（借方の合計と
   * 貸方の合計の差）で、差は実績から予算を引いた額。締めていない月は実績と差を null にし、合計に数えない。明細の無い
   * 月の予算は0とみなす。仕訳に組織の軸が無いため、会社全体の予算だけを比べる。結果に予算の版、承認の申請番号、仕訳を
   * 読んだ範囲と時刻、最後に計上した仕訳の番号を残す。
   */
  compareBudgetActuals(input: BudgetVarianceInput) {
    const snapshot = input.budget.snapshot
    const revision = input.budget.revision
    if (snapshot.status !== "confirmed" || snapshot.confirmation?.revision !== revision)
      return "budget_not_confirmed" as const
    if (snapshot.scope.kind !== "company") return "budget_actuals_unattributed" as const
    const months = budgetMonthRules.list(snapshot.fiscal_year)
    const closed = new Set(input.journal.closed_months.filter((month) => months.includes(month)))
    const accounts = new Map(input.journal.accounts.map((account) => [account.id, account]))
    const planned = new Map(
      snapshot.lines.map((line) => [`${line.account_id}:${line.month}`, line.amount_yen]),
    )
    const totals = new Map(
      input.journal.totals.map((total) => [`${total.account_id}:${total.month}`, total]),
    )
    const ids = [...new Set(snapshot.lines.map((line) => line.account_id))]
    if (ids.some((id) => !accounts.has(id))) return "budget_account_unavailable" as const

    const rows = []
    for (const id of ids) {
      const account = accounts.get(id)!
      let budget = 0n
      let closedBudget = 0n
      let actual = 0n
      const monthly = months.map((month) => {
        const amount = BigInt(planned.get(`${id}:${month}`) ?? 0)
        budget += amount
        if (!closed.has(month))
          return { month, closed: false, budget_yen: amount, actual_yen: null, variance_yen: null }
        const total = totals.get(`${id}:${month}`)
        const net = BigInt(total?.debit_yen ?? 0) - BigInt(total?.credit_yen ?? 0)
        const value = account.normal_side === "debit" ? net : -net
        closedBudget += amount
        actual += value
        return {
          month,
          closed: true,
          budget_yen: amount,
          actual_yen: value,
          variance_yen: value - amount,
        }
      })
      const values = monthly.flatMap((item) => [
        item.budget_yen,
        item.actual_yen,
        item.variance_yen,
      ])
      const sums = [budget, closedBudget, actual, actual - closedBudget].map(
        CompareBudgetActualsService.safe,
      )
      if (
        [
          ...values.map((value) => (value === null ? 0 : CompareBudgetActualsService.safe(value))),
          ...sums,
        ].includes(null)
      )
        return "budget_amount_out_of_range" as const
      rows.push({
        account_id: id,
        account_revision: account.revision,
        code: account.code,
        name: account.name,
        normal_side: account.normal_side,
        status: account.status,
        budget_yen: Number(budget),
        closed_budget_yen: Number(closedBudget),
        actual_yen: Number(actual),
        variance_yen: Number(actual - closedBudget),
        months: monthly.map((item) => ({
          month: item.month,
          closed: item.closed,
          budget_yen: Number(item.budget_yen),
          actual_yen: item.actual_yen === null ? null : Number(item.actual_yen),
          variance_yen: item.variance_yen === null ? null : Number(item.variance_yen),
        })),
      })
    }
    rows.sort((left, right) => (left.code < right.code ? -1 : left.code > right.code ? 1 : 0))
    const first = months[0]!
    const last = months[months.length - 1]!
    return {
      budget: {
        id: snapshot.id,
        revision,
        title: snapshot.title,
        fiscal_year: snapshot.fiscal_year,
        scope: snapshot.scope,
        application_number: snapshot.confirmation.application_number,
        organization_unit: snapshot.confirmation.organization_unit,
      },
      journal: {
        from: budgetMonthRules.range(first).starts_on,
        to: budgetMonthRules.range(last).ends_on,
        closed_months: months.filter((month) => closed.has(month)),
        last_posting_number: input.journal.last_posting_number,
        read_at: input.asOf,
      },
      accounts: rows,
    }
  }
}
