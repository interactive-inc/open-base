import { ConflictError } from "@open-base/core/lib/errors"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import type { InvoiceTaxingValue } from "@open-base/core/accounting/invoice/domain/values/invoice-taxing.value"

export class ReconcileInvoiceTaxService {
  /**
   * 計算した税額と請求書の明細を照合する。明細ごとに区分と取引の日付が一致し、税抜なら明細の合計が
   * 税抜の対価の合計と、税込なら税込の対価の合計と等しく、税率の組を足すと請求書の合計になる。
   */
  reconcileInvoiceTax(invoice: InvoiceChangeValue, taxing: InvoiceTaxingValue) {
    const expected =
      invoice.price_basis === "exclusive" ? taxing.tax.consideration_minor : taxing.tax.total_minor

    const matched =
      taxing.tax.price_basis === invoice.price_basis &&
      ReconcileInvoiceTaxService.matchesLines(invoice, taxing) &&
      invoice.linesTotal === BigInt(expected) &&
      taxing.isBalanced

    return matched ? null : new ConflictError("invoice_tax_mismatch")
  }

  private static matchesLines(invoice: InvoiceChangeValue, taxing: InvoiceTaxingValue) {
    return (
      taxing.tax.lines.length === invoice.lines.length &&
      taxing.tax.lines.every((line, index) => {
        const source = invoice.lines[index]

        return (
          line.index === index &&
          source?.tax.category === line.category &&
          source.tax.taxed_on === line.taxed_on &&
          source.tax.date_basis === line.date_basis
        )
      })
    )
  }
}
