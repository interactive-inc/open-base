import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ExpenseChangeValue } from "@open-base/core/accounting/expense/domain/values/expense-change.value"
import type { ExpenseSupplier } from "@open-base/core/accounting/expense/lib/expense-tax-rules"
import { ExpenseRepository } from "@open-base/core/accounting/expense/infrastructure/repositories/expense.repository"
import { TaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"
import { TaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/open-tax-registrations"

type Props = Readonly<{
  expense: ExpenseChangeValue
  /** 課税期間の初日の月日（`04-01` の形）。決めていなければ null。 */
  taxPeriodStart: string | null
}>

type TaxGroups = ReadonlyArray<
  Readonly<{ kind: string; lines: readonly number[]; tax_minor: number; total_minor: number }>
>

type Period = Readonly<{ starts_on: string; prior_inclusive_minor: number }>

const ROUNDINGS = ["floor", "ceil", "half_up"] as const

/**
 * 経費の支払先の登録、税額、控除の割合を求める。税率は支払った日で選び、税込の記載を税率ごとに一回だけ
 * 割り戻す。端数処理は領収書に書かれた税額を再現するものを選び、書かれていなければ切り捨てにする。
 * 登録の無い相手からの課税の仕入は、課税期間で上限を数えて割合を求める。
 */
export class CalculateExpenseTax {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const expense = props.expense
    const supplier = await this.supplierOf(expense)

    if (supplier instanceof ApplicationError) {
      return supplier
    }

    const tax = this.taxOf(expense)

    if (tax instanceof ApplicationError) {
      return tax
    }

    const counts =
      supplier.status === "unregistered" && tax.groups.some((group) => group.kind === "taxable")

    if (counts && props.taxPeriodStart === null) {
      return new UnavailableError("expense_tax_period_unavailable")
    }

    const period =
      counts && props.taxPeriodStart !== null
        ? await this.periodOf(expense, props.taxPeriodStart)
        : null

    const deductions = this.deductionsOf(expense, supplier, tax.groups, period)

    if (deductions instanceof ApplicationError) {
      return deductions
    }

    return { supplier, tax, deductions, tax_period: period }
  }

  /**
   * 領収書に登録番号があるときだけ登録のある相手とする。取引先の登録情報があれば、支払った日の登録と
   * 番号が一致することを確かめる。
   */
  private async supplierOf(expense: ExpenseChangeValue): Promise<ExpenseSupplier | ConflictError> {
    const number = expense.payee.registration_number
    const counterparty = expense.payee.counterparty

    const found = counterparty
      ? await new TaxRegistrations(this.c).supplierOn(counterparty.id, expense.spent_on)
      : null

    if (found?.profile && number !== null && found.registration?.number !== number) {
      return new ConflictError("expense_registration_mismatch")
    }

    return {
      status: number === null ? "unregistered" : "registered",
      registration_number: number,
      basis: found?.profile ? "profile" : "receipt",
      profile: found?.profile ?? null,
    }
  }

  private taxOf(expense: ExpenseChangeValue) {
    const calculator = new TaxCalculator()

    const lines = expense.lines.map((line) => ({
      amount_minor: line.amount_minor,
      category: line.category,
      taxed_on: expense.spent_on,
      date_basis: "delivery",
      transitional: line.transitional,
    }))

    for (const rounding of ROUNDINGS) {
      const result = calculator.invoice({
        currency: "JPY",
        price_basis: "inclusive",
        rounding,
        lines,
      })

      if (result instanceof ApplicationError) {
        return new ConflictError("expense_tax_invalid", undefined, { cause: result })
      }

      if (this.reproduces(result.groups, expense.lines)) {
        return { ...result, price_basis: "inclusive" as const }
      }
    }

    return new ConflictError("expense_tax_mismatch")
  }

  /** 領収書に書かれた税額が、税率ごとに一回だけ端数処理した税額と一致するか。書かれていない組は問わない。 */
  private reproduces(groups: TaxGroups, lines: ExpenseChangeValue["lines"]) {
    return groups.every((group) => {
      const values = group.lines.map((index) => lines[index]?.stated_tax_minor ?? null)

      if (values.every((value) => value === null)) {
        return true
      }

      return (
        values.every((value) => value !== null) &&
        values.reduce((sum: number, value) => sum + (value ?? 0), 0) === group.tax_minor
      )
    })
  }

  /** 支払った日を含む課税期間の初日と、その期間に同じ取引先へ立て替えた他の経費の合計。 */
  private async periodOf(expense: ExpenseChangeValue, monthDay: string): Promise<Period> {
    const year = Number(expense.spent_on.slice(0, 4))
    const candidate = `${String(year).padStart(4, "0")}-${monthDay}`

    const startsOn =
      candidate <= expense.spent_on ? candidate : `${String(year - 1).padStart(4, "0")}-${monthDay}`

    const counterparty = expense.payee.counterparty

    const prior = counterparty
      ? await new ExpenseRepository(this.c).priorFromPayee(
          counterparty.id,
          startsOn,
          expense.spent_on,
          expense.id,
        )
      : 0

    return { starts_on: startsOn, prior_inclusive_minor: prior }
  }

  private deductionsOf(
    expense: ExpenseChangeValue,
    supplier: ExpenseSupplier,
    groups: TaxGroups,
    period: Period | null,
  ) {
    const calculator = new TaxCalculator()
    const deductions = []
    let prior = period?.prior_inclusive_minor ?? 0

    for (const entry of groups.entries()) {
      const index = entry[0]
      const group = entry[1]

      if (group.kind !== "taxable") {
        continue
      }

      const result = calculator.deduction({
        category: expense.lines[group.lines[0] ?? -1]?.category,
        taxed_on: expense.spent_on,
        inclusive_minor: group.total_minor,
        supplier: supplier.status,
        records_kept: true,
        period: period && { starts_on: period.starts_on, prior_inclusive_minor: prior },
      })

      if (result instanceof ApplicationError) {
        return new ConflictError("expense_tax_invalid", undefined, { cause: result })
      }

      prior += group.total_minor

      deductions.push({
        group: index,
        rule_version: result.rule_version,
        cap_version: result.cap_version,
        reason: result.reason,
        portions: result.portions.map((portion) => ({ ...portion })),
      })
    }

    return deductions
  }
}
