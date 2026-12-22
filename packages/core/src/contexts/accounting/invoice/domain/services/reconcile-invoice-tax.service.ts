import { ConflictError } from "@open-base/core/lib/errors"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import { invoiceFieldRules } from "@open-base/core/accounting/invoice/lib/invoice-field-rules"
import type { InvoiceTaxResult } from "@open-base/core/accounting/invoice/lib/invoice-tax-rules"

export class ReconcileInvoiceTaxService {
  /**
   * 計算した税額と請求書の明細を照合する。明細ごとに区分と取引の日付が一致し、税抜なら明細の合計が
   * 税抜の対価の合計と、税込なら税込の対価の合計と等しく、税率の組を足すと請求書の合計になる。
   */
  reconcileInvoiceTax(invoice: InvoiceChangeValue, result: InvoiceTaxResult) {
    const matched =
      result.price_basis === invoice.price_basis &&
      result.lines.length === invoice.lines.length &&
      result.lines.every((line, index) => {
        const source = invoice.lines[index]

        return (
          line.index === index &&
          source?.tax.category === line.category &&
          source.tax.taxed_on === line.taxed_on &&
          source.tax.date_basis === line.date_basis
        )
      })

    if (!matched) {
      return new ConflictError("invoice_tax_mismatch")
    }

    const base = invoiceFieldRules.sumMinor(invoice.lines.map((line) => line.amount_minor))

    const expected =
      invoice.price_basis === "exclusive" ? result.consideration_minor : result.total_minor

    const groups = (pick: (group: InvoiceTaxResult["groups"][number]) => number) =>
      invoiceFieldRules.sumMinor(result.groups.map(pick))

    const balanced =
      base === BigInt(expected) &&
      groups((group) => group.consideration_minor) === BigInt(result.consideration_minor) &&
      groups((group) => group.tax_minor) === BigInt(result.tax_minor) &&
      groups((group) => group.total_minor) === BigInt(result.total_minor) &&
      BigInt(result.consideration_minor) + BigInt(result.tax_minor) === BigInt(result.total_minor)

    return balanced ? null : new ConflictError("invoice_tax_mismatch")
  }
}
