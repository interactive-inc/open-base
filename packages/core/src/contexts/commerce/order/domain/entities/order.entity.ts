import {
  approvedAgreement,
  type ApprovalEvidence,
} from "@open-base/core/commerce/order/domain/approval"
import {
  orderCommandSchema,
  type OrderCommand,
} from "@open-base/core/commerce/order/domain/order-command"
import { agreementSchema, type Agreement } from "@open-base/core/commerce/order/domain/agreement"

export const orderSnapshotSchema = orderCommandSchema.extend({ agreement: agreementSchema })
export type OrderSnapshot = OrderCommand & { agreement: Agreement }

export class OrderEntity {
  private constructor(readonly snapshot: Readonly<OrderSnapshot>) {}
  static change(
    previous: OrderSnapshot | null,
    input: OrderCommand,
    evidence: ApprovalEvidence | null,
  ) {
    const next = Object.freeze(orderCommandSchema.parse(input))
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
    const agreement = previous?.agreement ?? (evidence && approvedAgreement(next, evidence))
    if (!agreement || (previous && evidence)) return null
    return new OrderEntity(orderSnapshotSchema.parse({ ...next, agreement }))
  }
}
