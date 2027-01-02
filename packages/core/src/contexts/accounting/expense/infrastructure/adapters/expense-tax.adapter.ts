import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ExpenseChangeValue } from "@open-base/core/accounting/expense/domain/values/expense-change.value"
import { ExpenseCapAdapter } from "@open-base/core/accounting/expense/infrastructure/adapters/expense-cap.adapter"
import { ExpenseTaxingValue } from "@open-base/core/accounting/expense/domain/values/expense-taxing.value"
import { TaxCalculator } from "@open-base/core/accounting/tax/interface/operations/tax-calculator"
import { TaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/tax-registrations"

type Props = Readonly<{
  expense: ExpenseChangeValue
  /** 課税期間の初日の月日（`04-01` の形）。決めていなければ null。 */
  taxPeriodStart: string | null
  taxPeriodMonths?: string
}>

type TaxGroups = ReadonlyArray<
  Readonly<{ kind: string; lines: readonly number[]; total_minor: number }>
>

type Supplier = Readonly<{
  status: "registered" | "unregistered"
  registration_number: string | null
  basis: "profile" | "receipt"
  profile: { id: string; revision: number } | null
}>

type Period = Readonly<{
  year_starts_on?: string
  starts_on: string
  prior_inclusive_minor: number
}>

const ROUNDINGS = ["floor", "ceil", "half_up"] as const

/**
 * 経費の支払先の登録、税額、控除の割合を求める。税率は支払った日で選び、税込の記載を税率ごとに一回だけ
 * 割り戻す。端数処理は領収書に書かれた税額を再現するものを選び、書かれていなければ切り捨てにする。
 * 登録の無い相手からの課税の仕入は、課税期間で上限を数えて割合を求める。
 */
export class ExpenseTaxAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const supplier = await this.supplierOf(props.expense)

    if (supplier instanceof ApplicationError) {
      return supplier
    }

    const tax = this.taxOf(props.expense)

    if (tax instanceof ApplicationError) {
      return tax
    }

    const counts =
      supplier.status === "unregistered" && tax.groups.some((group) => group.kind === "taxable")

    const starts = ExpenseTaxingValue.period(
      props.expense.spent_on,
      props.taxPeriodStart,
      props.taxPeriodMonths,
    )

    if (counts && !starts) {
      return new UnavailableError("expense_tax_period_unavailable")
    }

    const period = counts && starts ? await this.periodOf(props.expense, starts) : null

    if (period instanceof ApplicationError) {
      return period
    }

    const deductions = ExpenseTaxAdapter.deductionsOf(props.expense, supplier, tax.groups, period)

    if (deductions instanceof ApplicationError) {
      return deductions
    }

    return { supplier, tax, deductions, tax_period: period }
  }

  /**
   * 領収書に登録番号があるときだけ登録のある相手とする。取引先の登録情報があれば、支払った日の登録と
   * 番号が一致することを確かめる。
   */
  private async supplierOf(expense: ExpenseChangeValue): Promise<Supplier | ConflictError> {
    const number = expense.payee.registration_number
    const counterparty = expense.payee.counterparty

    const found = counterparty
      ? await new TaxRegistrations(this.c).supplierOn(counterparty.id, expense.spent_on)
      : null

    if (found?.profile && (found.registration?.number ?? null) !== number) {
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

      if (expense.statesTaxOf(result.groups)) {
        return { ...result, price_basis: "inclusive" as const }
      }
    }

    return new ConflictError("expense_tax_mismatch")
  }

  private async periodOf(
    expense: ExpenseChangeValue,
    starts: Omit<Period, "prior_inclusive_minor">,
  ): Promise<Period | UnavailableError> {
    const counterparty = expense.payee.counterparty

    const prior = counterparty
      ? await new ExpenseCapAdapter(this.c).prior({
          id: expense.id,
          supplier: counterparty.id,
          from: starts.year_starts_on ?? starts.starts_on,
          to: expense.spent_on,
        })
      : 0

    return prior instanceof ApplicationError ? prior : { ...starts, prior_inclusive_minor: prior }
  }

  static deductionsOf(
    expense: ExpenseChangeValue,
    supplier: Supplier,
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
