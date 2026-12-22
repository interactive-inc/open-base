import {
  type ApprovedQuotation,
  ApprovalService,
} from "@open-base/core/commerce/order/domain/services/approval.service"
import {
  type OrderCommand,
  OrderChangeValue,
} from "@open-base/core/commerce/order/domain/values/order-change.value"
import { type Agreement, agreementRules } from "@open-base/core/commerce/order/lib/agreement-rules"

export const orderSnapshotSchema = OrderChangeValue.schema.extend({
  agreement: agreementRules.schema,
})
export type OrderSnapshot = OrderCommand & { agreement: Agreement }

type Props = Readonly<{
  id: string
  expectedRevision: 0 | 1
  quotationId: string
  quotationRevision: number
  applicationNumber: number
  confirmationReference: string
  status: "confirmed" | "cancelled"
  reason: string
  agreement: {
    name: string
    opportunity_id: string
    customer_id: string
    customer_revision: number
    customer_name: string
    currency: string
    valid_through: string
    lines: {
      offering_id: string
      offering_revision: number
      offering_name: string
      quantity: number
      unit_minor: number
      discount_minor: number
    }[]
    total_minor: number
    terms: string
  }
}>

export class OrderEntity {
  readonly id
  readonly expectedRevision
  readonly quotationId
  readonly quotationRevision
  readonly applicationNumber
  readonly confirmationReference
  readonly status
  readonly reason
  readonly agreement

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.quotationId = props.quotationId
    this.quotationRevision = props.quotationRevision
    this.applicationNumber = props.applicationNumber
    this.confirmationReference = props.confirmationReference
    this.status = props.status
    this.reason = props.reason
    this.agreement = props.agreement
    Object.freeze(this)
  }
  static change(
    previous: OrderSnapshot | null,
    input: OrderCommand,
    approved: ApprovedQuotation | null,
  ) {
    const next = new OrderChangeValue(input)
    if (previous === null) {
      if (next.expected_revision !== 0 || next.status !== "confirmed") return null
    } else if (
      next.status !== "cancelled" ||
      next.expected_revision !== 1 ||
      previous.id !== next.id ||
      previous.status !== "confirmed" ||
      previous.quotation_id !== next.quotation_id ||
      previous.quotation_revision !== next.quotation_revision ||
      previous.application_number !== next.application_number ||
      previous.confirmation_reference !== next.confirmation_reference
    )
      return null
    const agreement =
      previous?.agreement ?? (approved && new ApprovalService().approvedAgreement(next, approved))
    if (!agreement || (previous && approved)) return null
    const fields: Readonly<OrderSnapshot> = orderSnapshotSchema.parse({
      id: next.id,
      expected_revision: next.expected_revision,
      quotation_id: next.quotation_id,
      quotation_revision: next.quotation_revision,
      application_number: next.application_number,
      confirmation_reference: next.confirmation_reference,
      status: next.status,
      reason: next.reason,
      agreement,
    })
    return new OrderEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      quotationId: fields.quotation_id,
      quotationRevision: fields.quotation_revision,
      applicationNumber: fields.application_number,
      confirmationReference: fields.confirmation_reference,
      status: fields.status,
      reason: fields.reason,
      agreement: fields.agreement,
    })
  }
}
