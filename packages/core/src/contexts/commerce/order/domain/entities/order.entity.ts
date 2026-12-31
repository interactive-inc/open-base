import type { ApprovedQuotationValue } from "@open-base/core/commerce/order/domain/values/approved-quotation.value"
import type { OrderChangeValue } from "@open-base/core/commerce/order/domain/values/order-change.value"
import type { OrderAgreementValue } from "@open-base/core/commerce/order/domain/values/order-agreement.value"

type Props = Readonly<{
  id: string
  revision: 1 | 2
  quotationId: string
  quotationRevision: number
  /** 見積の承認の申請番号。値引きも単価の引き下げも無い見積を、承認を省いて受注したなら null。 */
  applicationNumber: number | null
  contract?: OrderChangeValue["contract"] | undefined
  confirmationReference: string
  status: "confirmed" | "cancelled"
  reason: string
  agreement: OrderAgreementValue
}>

/** 受注の一つの版。版1で確定し、取り消すと版2になる。合意した条件は取り消しても変えない。 */
export class OrderEntity {
  readonly id
  readonly revision
  readonly quotationId
  readonly quotationRevision
  readonly applicationNumber
  readonly contract
  readonly confirmationReference
  readonly status
  readonly reason
  readonly agreement

  constructor(props: Props) {
    this.id = props.id
    this.revision = props.revision
    this.quotationId = props.quotationId
    this.quotationRevision = props.quotationRevision
    this.applicationNumber = props.applicationNumber
    this.contract = props.contract ?? null
    this.confirmationReference = props.confirmationReference
    this.status = props.status
    this.reason = props.reason
    this.agreement = props.agreement
    Object.freeze(this)
  }

  /** 承認を受けたか、承認を省ける見積から、新しい受注を確定する。 */
  static confirm(change: OrderChangeValue, approved: ApprovedQuotationValue): OrderEntity | null {
    if (change.status !== "confirmed" || change.expectedRevision !== 0) {
      return null
    }

    const agreement = approved.agreementFor(change)

    if (!agreement) {
      return null
    }

    return new OrderEntity({
      id: change.id,
      revision: 1,
      quotationId: change.quotationId,
      quotationRevision: change.quotationRevision,
      applicationNumber: change.applicationNumber,
      contract: change.contract,
      confirmationReference: change.confirmationReference,
      status: "confirmed",
      reason: change.reason,
      agreement,
    })
  }

  /** 確定した受注を取り消す。見積と発注の根拠は差し替えられない。 */
  cancel(change: OrderChangeValue): OrderEntity | null {
    if (
      this.status !== "confirmed" ||
      change.status !== "cancelled" ||
      change.expectedRevision !== this.revision ||
      !this.hasSameGrounds(change)
    ) {
      return null
    }

    return new OrderEntity({
      id: this.id,
      revision: 2,
      quotationId: this.quotationId,
      quotationRevision: this.quotationRevision,
      applicationNumber: this.applicationNumber,
      contract: this.contract,
      confirmationReference: this.confirmationReference,
      status: "cancelled",
      reason: change.reason,
      agreement: this.agreement,
    })
  }

  /** この版が、その依頼を記録したものか。同じ依頼の再送を見分ける。 */
  isResultOf(change: OrderChangeValue): boolean {
    return (
      this.revision === change.expectedRevision + 1 &&
      this.status === change.status &&
      this.reason === change.reason &&
      this.hasSameGrounds(change)
    )
  }

  private hasSameGrounds(change: OrderChangeValue): boolean {
    return (
      this.id === change.id &&
      this.quotationId === change.quotationId &&
      this.quotationRevision === change.quotationRevision &&
      this.applicationNumber === change.applicationNumber &&
      this.contract?.id === change.contract?.id &&
      this.contract?.revision === change.contract?.revision &&
      this.confirmationReference === change.confirmationReference
    )
  }
}
