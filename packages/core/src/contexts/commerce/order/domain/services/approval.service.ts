import { type Agreement, agreementRules } from "@open-base/core/commerce/order/lib/agreement-rules"
import type { OrderCommand } from "@open-base/core/commerce/order/domain/values/order-change.value"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"

/** 提出した見積の本文と、Systemが確かめた承認。 */
export type ApprovedQuotation = Readonly<{
  approval: ApprovedSubmission
  payload: Readonly<{
    quotation_id: string
    quotation_revision: number
    currency: string
    total_minor: number
    quotation_terms: string
  }>
}>

export class ApprovalService {
  /** 設定（`<key>@<revision>:<通貨>`）が見積の通貨を扱うときだけ、Systemで照合する手続きを返す。 */
  procedureFor(configured: string, currency: string): string | null {
    const suffix = `:${currency}`
    return configured.endsWith(suffix) ? configured.slice(0, -suffix.length) : null
  }

  approvedAgreement(order: OrderCommand, item: ApprovedQuotation): Agreement | null {
    const payload = item.payload
    if (
      payload.quotation_id !== order.quotation_id ||
      payload.quotation_revision !== order.quotation_revision ||
      !item.approval.matches(order.application_number, payload)
    )
      return null
    const agreement = agreementRules.schema.parse(JSON.parse(payload.quotation_terms))
    return agreement.currency === payload.currency && agreement.total_minor === payload.total_minor
      ? agreement
      : null
  }
}
