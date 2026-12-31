import { ConflictError } from "@open-base/core/lib/errors"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"

/** 受注で合意した条件のうち、請求書と照合する項目。入口が受注の公開操作で読んで渡す。 */
type Agreement = Readonly<{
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
   * 合意した商品名と単価を保つ。開始位置を省いた行は明細の全量、指定した行は範囲内の数量だけを写す。
   * 値引きの累計を開始の直前と末尾で切り捨てて差を取ると、請求の順序によらず全量の合計が合う。
   */
  checkInvoiceOrder(invoice: InvoiceChangeValue, order: Agreement | null) {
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

      if (
        !agreed ||
        agreed.offering_name !== line.description ||
        agreed.unit_minor !== line.unit_minor
      ) {
        return false
      }

      if (line.order_start === undefined) {
        return agreed.quantity === line.quantity && agreed.discount_minor === line.discount_minor
      }

      const before = BigInt(line.order_start) - 1n
      const through = before + BigInt(line.quantity)
      const total = BigInt(agreed.quantity)
      const discount = BigInt(agreed.discount_minor)

      return (
        through <= total &&
        (discount * through) / total - (discount * before) / total === BigInt(line.discount_minor)
      )
    })

    return copied ? null : new ConflictError("invoice_order_mismatch")
  }
}
