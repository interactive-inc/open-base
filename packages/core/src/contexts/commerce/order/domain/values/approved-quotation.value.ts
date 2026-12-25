import { OrderAgreementValue } from "@open-base/core/commerce/order/domain/values/order-agreement.value"
import type { OrderChangeValue } from "@open-base/core/commerce/order/domain/values/order-change.value"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"

type Props = Readonly<{
  /** Systemが確かめた承認。申請番号の無い依頼なら null。 */
  approval: ApprovedSubmission | null
  /** 値引きも単価の引き下げも無い見積の承認を省くと、導入先が決めているか。 */
  isWaivedAtListPrice: boolean
  payload: Readonly<{
    quotation_id: string
    quotation_revision: number
    currency: string
    total_minor: number
    quotation_terms: string
  }>
}>

/** 提出した見積の本文と、受注してよい根拠。根拠は、Systemが確かめた承認か、承認を省くという導入先の決まり。 */
export class ApprovedQuotationValue {
  private readonly approval
  private readonly isWaivedAtListPrice
  private readonly payload

  constructor(props: Props) {
    this.approval = props.approval
    this.isWaivedAtListPrice = props.isWaivedAtListPrice
    this.payload = props.payload
    Object.freeze(this)
  }

  /**
   * 依頼が指す見積の版と申請番号が承認と一致するときだけ、合意した条件を返す。申請番号の無い依頼には、承認を省いてよい
   * 見積のときだけ返す。
   */
  agreementFor(change: OrderChangeValue): OrderAgreementValue | null {
    if (
      this.payload.quotation_id !== change.quotationId ||
      this.payload.quotation_revision !== change.quotationRevision
    ) {
      return null
    }

    const agreement = new OrderAgreementValue(JSON.parse(this.payload.quotation_terms))

    const isAccepted =
      change.applicationNumber === null
        ? this.isWaivedAtListPrice && agreement.isAtListPrice
        : this.approval?.matches(change.applicationNumber, this.payload)

    return isAccepted &&
      agreement.currency === this.payload.currency &&
      agreement.total_minor === this.payload.total_minor
      ? agreement
      : null
  }
}
