import { ConflictError } from "@open-base/core/lib/errors"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import type { InvoiceTaxingValue } from "@open-base/core/accounting/invoice/domain/values/invoice-taxing.value"

/** 元の請求書の最新の版と、他の返還の請求書で既に返した税額。 */
type Original = Readonly<{
  invoice: InvoiceChangeValue
  taxing: InvoiceTaxingValue
  returned: readonly InvoiceTaxingValue[]
}>

export class CheckInvoiceOriginalService {
  /**
   * 返還の請求書は、同じ相手に交付して取り消していない請求書を指し、税率の組ごとに、既に返した額と
   * 合わせて元の請求書の税込の額を超えない。修正して交付し直す請求書は、同じ相手の取り消した請求書を指す。
   */
  checkInvoiceOriginal(
    invoice: InvoiceChangeValue,
    taxing: InvoiceTaxingValue,
    original: Original | null,
  ) {
    if (invoice.original === null) {
      return null
    }

    if (
      !original ||
      original.invoice.kind !== "invoice" ||
      original.invoice.counterparty.id !== invoice.counterparty.id ||
      original.invoice.status !== (invoice.kind === "return" ? "issued" : "voided") ||
      invoice.issued_on < original.invoice.issued_on
    ) {
      return new ConflictError("invoice_original_invalid")
    }

    return invoice.kind === "invoice" || original.taxing.allowsReturn(taxing, original.returned)
      ? null
      : new ConflictError("invoice_return_exceeds")
  }
}
