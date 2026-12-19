import type { ExpenseCommand } from "@open-base/core/accounting/expense/domain/expense-command"
import { sumMinor } from "@open-base/core/accounting/expense/domain/schemas/expense-field.schema"
import type {
  ExpenseDeduction,
  ExpenseSupplier,
  ExpenseTaxResult,
} from "@open-base/core/accounting/expense/domain/schemas/expense-tax.schema"

export type ExpenseTaxing = Readonly<{
  supplier: ExpenseSupplier
  tax: ExpenseTaxResult
  deductions: readonly ExpenseDeduction[]
  tax_period: Readonly<{ starts_on: string; prior_inclusive_minor: number }> | null
}>

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * 計算した税額と控除の割合を経費の記載と照合する。明細ごとに区分と経過措置が一致し、税率は支払った日で
 * 選び、税込の合計が明細の合計と等しい。領収書に税額が書かれた組は、その税額と一回だけ端数処理した税額が
 * 一致する。課税の組ごとに控除の割合が一つあり、その額を足すと組の税込の額になる。
 */
export function reconcileExpenseTax(expense: ExpenseCommand, taxing: ExpenseTaxing) {
  const { tax, supplier } = taxing
  const lined =
    tax.lines.length === expense.lines.length &&
    tax.lines.every((line, index) => {
      const source = expense.lines[index]
      return (
        line.index === index &&
        source?.category === line.category &&
        same(source.transitional, line.transitional) &&
        line.taxed_on === expense.spent_on &&
        line.date_basis === "delivery"
      )
    })
  const groups = (pick: (group: ExpenseTaxResult["groups"][number]) => number) =>
    sumMinor(tax.groups.map(pick))
  const balanced =
    sumMinor(expense.lines.map((line) => line.amount_minor)) === BigInt(tax.total_minor) &&
    groups((group) => group.consideration_minor) === BigInt(tax.consideration_minor) &&
    groups((group) => group.tax_minor) === BigInt(tax.tax_minor) &&
    groups((group) => group.total_minor) === BigInt(tax.total_minor) &&
    BigInt(tax.consideration_minor) + BigInt(tax.tax_minor) === BigInt(tax.total_minor)
  const covered = tax.groups.flatMap((group) => group.lines).sort((a, b) => a - b)
  const stated = tax.groups.every((group) => {
    const values = group.lines.map((index) => expense.lines[index]?.stated_tax_minor ?? null)
    if (values.every((value) => value === null)) return true
    if (values.some((value) => value === null)) return false
    return sumMinor(values as number[]) === BigInt(group.tax_minor)
  })
  if (
    !lined ||
    !balanced ||
    !stated ||
    !same(
      covered,
      expense.lines.map((_, index) => index),
    )
  )
    return "expense_tax_mismatch" as const
  const supplied =
    supplier.registration_number === expense.payee.registration_number &&
    (supplier.basis === "receipt" || expense.payee.counterparty !== null)
  return supplied ? reconcileDeductions(expense, taxing) : ("expense_tax_mismatch" as const)
}

/**
 * 登録の無い相手からの課税の仕入があれば、上限を数えた課税期間を持つ。課税期間は支払った日より後に
 * 始まらない。
 */
function reconcileDeductions(expense: ExpenseCommand, taxing: ExpenseTaxing) {
  const { tax, supplier, deductions, tax_period } = taxing
  const taxable = tax.groups.flatMap((group, index) => (group.kind === "taxable" ? [index] : []))
  const counted = supplier.status === "unregistered" && taxable.length > 0
  const period =
    counted === (tax_period !== null) &&
    (tax_period === null || tax_period.starts_on <= expense.spent_on)
  const matched =
    period &&
    same(
      deductions.map((deduction) => deduction.group),
      taxable,
    ) &&
    deductions.every((deduction) => {
      const group = tax.groups[deduction.group]
      return (
        group !== undefined &&
        deduction.reason === supplier.status &&
        sumMinor(deduction.portions.map((portion) => portion.inclusive_minor)) ===
          BigInt(group.total_minor)
      )
    })
  return matched ? null : ("expense_tax_mismatch" as const)
}
