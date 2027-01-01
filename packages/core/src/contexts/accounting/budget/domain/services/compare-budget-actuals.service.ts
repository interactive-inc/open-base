import { ConflictError } from "@open-base/core/lib/errors"
import type { BudgetEntity } from "@open-base/core/accounting/budget/domain/entities/budget.entity"

type Unit = Readonly<{ organizationUnitId: string; parentOrganizationUnitId: string | null }>

/** 予算の科目の、読んだ時点の最新の版。照会が仕訳と帳簿の公開操作から渡す。 */
type BudgetJournalAccount = Readonly<{
  id: string
  revision: number
  code: string
  name: string
  /** 残高を持つ側。資産と費用は借方、負債、純資産、収益は貸方。 */
  normal_side: "debit" | "credit"
  status: "active" | "voided"
}>

/** 科目と月ごとの、計上した仕訳の明細の借方と貸方の合計。円の整数。 */
type BudgetJournalTotal = Readonly<{
  account_id: string
  month: string
  debit_yen: number
  credit_yen: number
}>

/** 照会が仕訳と帳簿の公開操作で一度に読む実績の元。 */
type BudgetJournalFacts = Readonly<{
  organization_id?: string
  accounts: readonly BudgetJournalAccount[]
  /** 年度の月のうち、読んだ時点で締めてある月。 */
  closed_months: readonly string[]
  totals: readonly BudgetJournalTotal[]
  /** 読んだ時点で最後に計上した仕訳の番号。計上が一件も無ければ null。 */
  last_posting_number: number | null
}>

type BudgetVarianceInput = Readonly<{
  budget: BudgetEntity
  journal: BudgetJournalFacts
  /** 仕訳を読んだ時刻。 */
  asOf: string
}>

export class CompareBudgetActualsService {
  private static readonly LIMIT = BigInt(Number.MAX_SAFE_INTEGER)
  private static readonly safe = (value: bigint) =>
    value > CompareBudgetActualsService.LIMIT || value < -CompareBudgetActualsService.LIMIT
      ? null
      : Number(value)

  /** 指定日に有効な組織から対象部門以下を一度だけたどる。ループ・重複で二重計上しない。 */
  subtree(root: string, units: readonly Unit[]) {
    const ids = new Set<string>()
    const children = new Map<string, string[]>()

    for (const unit of units) {
      if (ids.has(unit.organizationUnitId)) {
        return new ConflictError("budget_organization_unavailable")
      }

      ids.add(unit.organizationUnitId)

      if (unit.parentOrganizationUnitId !== null) {
        const group = children.get(unit.parentOrganizationUnitId) ?? []

        group.push(unit.organizationUnitId)
        children.set(unit.parentOrganizationUnitId, group)
      }
    }

    const queue = [root]

    for (const id of queue) {
      if (!ids.delete(id)) {
        return new ConflictError("budget_organization_unavailable")
      }

      for (const child of children.get(id) ?? []) {
        queue.push(child)
      }
    }

    return queue
  }

  /** 同じ年度・範囲の確定版の差分。追加と削除も取り出せるよう片方にない科目と月は0円とする。 */
  changes(budget: BudgetEntity, base: BudgetEntity) {
    if (!base.isConfirmed || !budget.isConfirmed || base.id !== budget.id) {
      return new ConflictError("budget_not_confirmed")
    }

    const lines = new Map<
      string,
      { account_id: string; month: string; before_yen: number; after_yen: number }
    >()

    for (const line of base.version.lines) {
      lines.set(`${line.account_id}:${line.month}`, {
        account_id: line.account_id,
        month: line.month,
        before_yen: line.amount_yen,
        after_yen: 0,
      })
    }

    for (const line of budget.version.lines) {
      const key = `${line.account_id}:${line.month}`

      lines.set(key, {
        account_id: line.account_id,
        month: line.month,
        before_yen: lines.get(key)?.before_yen ?? 0,
        after_yen: line.amount_yen,
      })
    }

    return {
      base_revision: base.revision,
      before_yen: base.totalYen,
      after_yen: budget.totalYen,
      delta_yen: budget.totalYen - base.totalYen,
      lines: [...lines.values()]
        .filter((line) => line.before_yen !== line.after_yen)
        .map((line) => ({ ...line, delta_yen: line.after_yen - line.before_yen })),
    }
  }

  /**
   * 確定した予算の版と、締めた月の計上した仕訳の実績を比べる。実績は科目が残高を持つ側の、その月の増減（借方の合計と
   * 貸方の合計の差）で、差は実績から予算を引いた額。締めていない月は実績と差を null にし、合計に数えない。明細の無い
   * 月の予算は0とみなす。予算と実績の組織を照合する。結果に予算の版、承認の申請番号、仕訳を
   * 読んだ範囲と時刻、最後に計上した仕訳の番号を残す。
   */
  compareBudgetActuals(input: BudgetVarianceInput) {
    const command = input.budget.version
    const confirmation = input.budget.confirmation

    if (!confirmation || !input.budget.isConfirmed) {
      return new ConflictError("budget_not_confirmed")
    }

    if (
      (command.scope.kind === "organization" ? command.scope.organization_id : undefined) !==
      input.journal.organization_id
    ) {
      return new ConflictError("budget_actuals_unattributed")
    }

    const months = command.fiscal_year.months
    const closed = new Set(input.journal.closed_months.filter((month) => months.includes(month)))
    const accounts = new Map(input.journal.accounts.map((account) => [account.id, account]))

    const planned = new Map(
      command.lines.map((line) => [`${line.account_id}:${line.month}`, line.amount_yen]),
    )

    const totals = new Map(
      input.journal.totals.map((total) => [`${total.account_id}:${total.month}`, total]),
    )

    const ids = [...new Set(command.lines.map((line) => line.account_id))]

    if (ids.some((id) => !accounts.has(id))) {
      return new ConflictError("budget_account_unavailable")
    }

    const rows = []

    for (const id of ids) {
      const account = accounts.get(id)!
      let budget = 0n
      let closedBudget = 0n
      let actual = 0n

      const monthly = months.map((month) => {
        const amount = BigInt(planned.get(`${id}:${month}`) ?? 0)

        budget += amount

        if (!closed.has(month)) {
          return { month, closed: false, budget_yen: amount, actual_yen: null, variance_yen: null }
        }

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
      ) {
        return new ConflictError("budget_amount_out_of_range")
      }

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

    return {
      budget: {
        id: command.id,
        revision: input.budget.revision,
        title: command.title,
        fiscal_year: command.fiscal_year,
        scope: command.scope,
        application_number: confirmation.application_number,
        organization_unit: confirmation.organization_unit,
      },
      journal: {
        from: command.fiscal_year.startsOn,
        to: command.fiscal_year.endsOn,
        closed_months: months.filter((month) => closed.has(month)),
        last_posting_number: input.journal.last_posting_number,
        read_at: input.asOf,
      },
      accounts: rows,
    }
  }
}
