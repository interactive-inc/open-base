import { ConflictError } from "@open-base/core/lib/errors"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import {
  type InvoiceTaxResult,
  invoiceTaxRules,
} from "@open-base/core/accounting/invoice/lib/invoice-tax-rules"

/** 元の請求書の最新の版と、他の返還の請求書で既に返した税率の組ごとの税込の額。照合だけに使う。 */
export type InvoiceOriginalTarget = Readonly<{
  kind: InvoiceChangeValue["kind"]
  status: InvoiceChangeValue["status"]
  counterparty_id: string
  issued_on: string
  tax_result: InvoiceTaxResult
  returned: ReadonlyArray<Readonly<{ key: string; total_minor: number }>>
}>

export class CheckInvoiceOriginalService {
  /**
   * 返還の請求書は、同じ相手に交付して取り消していない請求書を指し、税率の組ごとに、既に返した額と
   * 合わせて元の請求書の税込の額を超えない。修正して交付し直す請求書は、同じ相手の取り消した請求書を指す。
   */
  checkInvoiceOriginal(
    invoice: InvoiceChangeValue,
    tax: InvoiceTaxResult,
    original: InvoiceOriginalTarget | null,
  ) {
    if (invoice.original === null) {
      return null
    }

    if (
      !original ||
      original.kind !== "invoice" ||
      original.counterparty_id !== invoice.counterparty.id ||
      original.status !== (invoice.kind === "return" ? "issued" : "voided") ||
      invoice.issued_on < original.issued_on
    ) {
      return new ConflictError("invoice_original_invalid")
    }

    if (invoice.kind === "invoice") {
      return null
    }

    const limits = new Map(
      original.tax_result.groups.map((group) => [
        invoiceTaxRules.groupKey(group),
        BigInt(group.total_minor),
      ]),
    )

    for (const item of original.returned) {
      limits.set(item.key, (limits.get(item.key) ?? 0n) - BigInt(item.total_minor))
    }

    const within = tax.groups.every((group) => {
      const limit = limits.get(invoiceTaxRules.groupKey(group))

      return limit !== undefined && BigInt(group.total_minor) <= limit
    })

    return within ? null : new ConflictError("invoice_return_exceeds")
  }
}
