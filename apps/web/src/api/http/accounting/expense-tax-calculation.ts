import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { HTTPException } from "hono/http-exception"
import type { ExpenseChangeValue } from "@open-base/core/accounting/expense/domain/values/expense-change.value"
import type {
  ExpenseDrafting,
  ExpensePriorTotal,
} from "@open-base/core/accounting/expense/application/record-expense"
import { TaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"
import { TaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/open-tax-registrations"
import { RequireTaxProfileVersion } from "@open-base/core/accounting/tax/interface/queries/require-tax-profile-version"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"

const ROUNDINGS = ["floor", "ceil", "half_up"] as const
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/**
 * `EXPENSE_TAX_PERIOD_START` の課税期間の初日の月日（`04-01` の形）。未設定ならnull、形が違えば例外。
 * 2月29日は年によって無いため受け付けない。
 */
function parseExpenseTaxPeriodStart(value: string | undefined) {
  if (value === undefined || value.trim() === "") {
    return null
  }
  const matched = /^(\d{2})-(\d{2})$/.exec(value.trim())
  const month = Number(matched?.[1])
  const day = Number(matched?.[2])
  if (!matched || month < 1 || month > 12 || day < 1 || day > (DAYS_IN_MONTH[month - 1] ?? 0)) {
    throw new HTTPException(503, { message: "expense_tax_period_unavailable" })
  }
  return value.trim()
}

/** 月日で決まる課税期間のうち、その日を含む課税期間の初日。 */
function taxPeriodStartOn(monthDay: string, on: string) {
  const year = Number(on.slice(0, 4))
  const candidate = `${String(year).padStart(4, "0")}-${monthDay}`
  return candidate <= on ? candidate : `${String(year - 1).padStart(4, "0")}-${monthDay}`
}

type Taxed = Exclude<ReturnType<TaxCalculator["invoice"]>, ApplicationError>

/** 領収書に書かれた税額が、税率ごとに一回だけ端数処理した税額と一致するか。書かれていない組は問わない。 */
function reproduces(result: Taxed, lines: ExpenseChangeValue["lines"]) {
  return result.groups.every((group) => {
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

/**
 * 経費の支払先の登録、税額、控除の割合を消費税の公開操作で求める。税率は支払った日で選び、税込の記載を
 * 税率ごとに一回だけ割り戻す。端数処理は領収書に書かれた税額を再現するものを選び、書かれていなければ
 * 切り捨てにする。支払先は領収書に登録番号があるときだけ登録のある相手とし、取引先の登録情報があれば
 * その日の登録と番号が一致することを確かめ、登録情報の版が保存の時まで変わらないことを同じバッチで確かめる。
 * 登録の無い相手からの課税の仕入は、`EXPENSE_TAX_PERIOD_START` の課税期間で上限を数えて割合を求める。
 */
export function calculateExpenseTax(
  c: Context,
  actor: RevisionAccess,
  requires: (feature: string, key: string) => void,
  setting: string | undefined,
) {
  return async (
    expense: ExpenseChangeValue,
    prior: ExpensePriorTotal,
  ): Promise<ExpenseDrafting<D1PreparedStatement>> => {
    requires("tax", "tax:read")
    const { payee, spent_on } = expense
    const number = payee.registration_number
    const status = number === null ? ("unregistered" as const) : ("registered" as const)
    const guards: D1PreparedStatement[] = []
    let supplier = { status, registration_number: number, basis: "receipt", profile: null } as {
      status: typeof status
      registration_number: string | null
      basis: "receipt" | "profile"
      profile: { id: string; revision: number } | null
    }
    if (payee.counterparty) {
      requires("counterparty", "counterparty:read")
      const found = await new TaxRegistrations(withRevisionAccess(c, actor)).supplierOn(
        payee.counterparty.id,
        spent_on,
      )
      if (found.profile) {
        if (number !== null && found.registration?.number !== number) {
          return new ConflictError("expense_registration_mismatch")
        }
        supplier = { ...supplier, basis: "profile", profile: found.profile }
        guards.push(new RequireTaxProfileVersion(c).execute(found.profile))
      }
    }
    const calculator = new TaxCalculator()
    const lines = expense.lines.map((line) => ({
      amount_minor: line.amount_minor,
      category: line.category,
      taxed_on: spent_on,
      date_basis: "delivery",
      transitional: line.transitional,
    }))
    const results = ROUNDINGS.map((rounding) =>
      calculator.invoice({ currency: "JPY", price_basis: "inclusive", rounding, lines }),
    )
    const computed = results.flatMap((result) =>
      result instanceof ApplicationError ? [] : [result],
    )
    if (computed.length !== results.length) {
      return new ConflictError("expense_tax_invalid", undefined, {
        cause: results.find((result) => result instanceof ApplicationError),
      })
    }
    const tax = computed.find((result) => reproduces(result, expense.lines))
    if (!tax) {
      return new ConflictError("expense_tax_mismatch")
    }
    const taxable = tax.groups.flatMap((group, index) => (group.kind === "taxable" ? [index] : []))
    let tax_period: { starts_on: string; prior_inclusive_minor: number } | null = null
    if (supplier.status === "unregistered" && taxable.length > 0) {
      const monthDay = parseExpenseTaxPeriodStart(setting)
      if (monthDay === null) {
        throw new HTTPException(503, { message: "expense_tax_period_unavailable" })
      }
      const starts_on = taxPeriodStartOn(monthDay, spent_on)
      const total = payee.counterparty ? await prior(payee.counterparty.id, starts_on) : 0
      tax_period = { starts_on, prior_inclusive_minor: total }
    }
    let running = tax_period?.prior_inclusive_minor ?? 0
    const deductions = []
    for (const index of taxable) {
      const group = tax.groups[index]!
      const first = expense.lines[group.lines[0] ?? -1]
      const result = calculator.deduction({
        category: first?.category,
        taxed_on: spent_on,
        inclusive_minor: group.total_minor,
        supplier: supplier.status,
        records_kept: true,
        period: tax_period && { starts_on: tax_period.starts_on, prior_inclusive_minor: running },
      })
      if (result instanceof ApplicationError) {
        return new ConflictError("expense_tax_invalid", undefined, { cause: result })
      }
      running += group.total_minor
      deductions.push({
        group: index,
        rule_version: result.rule_version,
        cap_version: result.cap_version,
        reason: result.reason,
        portions: result.portions.map((portion) => ({ ...portion })),
      })
    }
    return { supplier, tax, deductions, tax_period, guards }
  }
}
