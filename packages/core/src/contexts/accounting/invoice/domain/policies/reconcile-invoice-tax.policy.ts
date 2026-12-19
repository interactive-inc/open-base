import type { InvoiceCommand } from "@open-base/core/accounting/invoice/domain/invoice-command"
import { sumMinor } from "@open-base/core/accounting/invoice/domain/schemas/invoice-field.schema"
import type { InvoiceTaxResult } from "@open-base/core/accounting/invoice/domain/schemas/invoice-tax.schema"

/**
 * 計算した税額と請求書の明細を照合する。明細ごとに区分と取引の日付が一致し、税抜なら明細の合計が
 * 税抜の対価の合計と、税込なら税込の対価の合計と等しく、税率の組を足すと請求書の合計になる。
 */
export function reconcileInvoiceTax(invoice: InvoiceCommand, result: InvoiceTaxResult) {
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
  if (!matched) return "invoice_tax_mismatch" as const
  const base = sumMinor(invoice.lines.map((line) => line.amount_minor))
  const expected =
    invoice.price_basis === "exclusive" ? result.consideration_minor : result.total_minor
  const groups = (pick: (group: InvoiceTaxResult["groups"][number]) => number) =>
    sumMinor(result.groups.map(pick))
  const balanced =
    base === BigInt(expected) &&
    groups((group) => group.consideration_minor) === BigInt(result.consideration_minor) &&
    groups((group) => group.tax_minor) === BigInt(result.tax_minor) &&
    groups((group) => group.total_minor) === BigInt(result.total_minor) &&
    BigInt(result.consideration_minor) + BigInt(result.tax_minor) === BigInt(result.total_minor)
  return balanced ? null : ("invoice_tax_mismatch" as const)
}
