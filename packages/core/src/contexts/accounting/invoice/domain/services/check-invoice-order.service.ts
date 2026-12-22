import { ConflictError } from "@open-base/core/lib/errors"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"

/** 受注で合意した条件のうち、請求書と照合する項目。ユースケースが受注の公開操作で読んで渡す。 */
export type InvoiceOrderAgreement = Readonly<{
  customer_id: string
  currency: string
  lines: ReadonlyArray<
    Readonly<{
      offering_name: string
      quantity: number
      unit_minor: number
      discount_minor: number
    }>
  >
}>

export class CheckInvoiceOrderService {
  /**
   * 受注から作る請求書は、受注の顧客に円で請求し、受注の明細を指す行は合意した商品名、数量、単価、値引きを
   * そのまま写す。受注の明細を分けて請求しない。指していない行（送料など）は足せる。
   */
  checkInvoiceOrder(invoice: InvoiceChangeValue, order: InvoiceOrderAgreement | null) {
    if (invoice.basis?.type !== "order") {
      return null
    }

    if (!order || order.customer_id !== invoice.counterparty.id || order.currency !== "JPY") {
      return new ConflictError("invoice_order_mismatch")
    }

    const copied = invoice.lines.every((line) => {
      if (line.order_line === null) {
        return true
      }

      const agreed = order.lines[line.order_line - 1]

      return (
        agreed !== undefined &&
        agreed.offering_name === line.description &&
        agreed.quantity === line.quantity &&
        agreed.unit_minor === line.unit_minor &&
        agreed.discount_minor === line.discount_minor
      )
    })

    return copied ? null : new ConflictError("invoice_order_mismatch")
  }
}
