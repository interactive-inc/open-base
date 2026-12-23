import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { ExpenseChangeValue } from "@open-base/core/accounting/expense/domain/values/expense-change.value"
import type { ExpenseTaxingValue } from "@open-base/core/accounting/expense/domain/values/expense-taxing.value"

export class ReconcileExpenseTaxService {
  /**
   * 計算した税額と控除の割合を経費の記載と照合する。明細ごとに区分と経過措置が一致し、税率は支払った日で
   * 選び、税込の合計が明細の合計と等しい。領収書に税額が書かれた組は、その税額と一回だけ端数処理した税額が
   * 一致する。課税の組ごとに控除の割合が一つあり、その額を足すと組の税込の額になる。
   */
  reconcileExpenseTax(expense: ExpenseChangeValue, taxing: ExpenseTaxingValue) {
    const matched =
      ReconcileExpenseTaxService.matchesLines(expense, taxing) &&
      expense.totalMinor === taxing.tax.total_minor &&
      taxing.isBalanced &&
      taxing.coversEachLine(expense.lines.length) &&
      expense.statesTaxOf(taxing.tax.groups) &&
      ReconcileExpenseTaxService.matchesSupplier(expense, taxing) &&
      ReconcileExpenseTaxService.matchesPeriod(expense, taxing) &&
      taxing.deductsEachTaxableGroup

    return matched ? null : new ConflictError("expense_tax_mismatch")
  }

  private static matchesLines(expense: ExpenseChangeValue, taxing: ExpenseTaxingValue) {
    return (
      taxing.tax.lines.length === expense.lines.length &&
      taxing.tax.lines.every((line, index) => {
        const source = expense.lines[index]

        return (
          line.index === index &&
          source?.category === line.category &&
          sameJson(source.transitional, line.transitional) &&
          line.taxed_on === expense.spent_on &&
          line.date_basis === "delivery"
        )
      })
    )
  }

  private static matchesSupplier(expense: ExpenseChangeValue, taxing: ExpenseTaxingValue) {
    return (
      taxing.supplier.registration_number === expense.payee.registration_number &&
      (taxing.supplier.basis === "receipt" || expense.payee.counterparty !== null)
    )
  }

  /**
   * 登録の無い相手からの課税の仕入があれば、上限を数えた課税期間を持つ。課税期間は支払った日より後に
   * 始まらない。
   */
  private static matchesPeriod(expense: ExpenseChangeValue, taxing: ExpenseTaxingValue) {
    return (
      taxing.countsTowardCap === (taxing.tax_period !== null) &&
      (taxing.tax_period === null || taxing.tax_period.starts_on <= expense.spent_on)
    )
  }
}
