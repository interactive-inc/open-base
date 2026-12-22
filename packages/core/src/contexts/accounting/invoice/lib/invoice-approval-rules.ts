/**
 * 承認の申請の本文。請求書の交付と、交付した請求書の取消を同じ手続きで判断し、`invoice_action` で
 * 区別する。版は追記だけで変えないため、請求書の識別子と版で承認する内容が一つに決まる。
 * `invoice_terms` は判断の画面に出す要約で、明細は件数だけを載せる。
 */
export type InvoiceApprovalPayload = Readonly<{
  invoice_action: "issue" | "void"
  invoice_record_id: string
  invoice_record_revision: number
  invoice_terms: string
}>

function payload(
  action: InvoiceApprovalPayload["invoice_action"],
  record: Readonly<{ id: string; expected_revision: number }>,
  terms: Readonly<Record<string, string | number | null>>,
): InvoiceApprovalPayload {
  return {
    invoice_action: action,
    invoice_record_id: record.id,
    invoice_record_revision: record.expected_revision + 1,
    invoice_terms: JSON.stringify(terms),
  }
}
export const invoiceApprovalRules = Object.freeze({ payload })
