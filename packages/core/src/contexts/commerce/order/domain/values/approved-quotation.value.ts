import { OrderAgreementValue } from "@open-base/core/commerce/order/domain/values/order-agreement.value"
import type { OrderChangeValue } from "@open-base/core/commerce/order/domain/values/order-change.value"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"

type Props = Readonly<{
  approval: ApprovedSubmission
  payload: Readonly<{
    quotation_id: string
    quotation_revision: number
    currency: string
    total_minor: number
    quotation_terms: string
  }>
}>

/** 提出した見積の本文と、Systemが確かめた承認。 */
export class ApprovedQuotationValue {
  private readonly approval
  private readonly payload

  constructor(props: Props) {
    this.approval = props.approval
    this.payload = props.payload
    Object.freeze(this)
  }

  /** 依頼が指す見積の版と申請番号が承認と一致するときだけ、合意した条件を返す。 */
  agreementFor(change: OrderChangeValue): OrderAgreementValue | null {
    if (
      this.payload.quotation_id !== change.quotationId ||
      this.payload.quotation_revision !== change.quotationRevision ||
      !this.approval.matches(change.applicationNumber, this.payload)
    ) {
      return null
    }

    const agreement = new OrderAgreementValue(JSON.parse(this.payload.quotation_terms))

    return agreement.currency === this.payload.currency &&
      agreement.total_minor === this.payload.total_minor
      ? agreement
      : null
  }
}
