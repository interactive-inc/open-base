import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import type { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsQuotationCurrent } from "@open-base/core/commerce/quotation/interface/queries/is-quotation-current"
import type { ReadSubmittedQuotation } from "@open-base/core/commerce/quotation/interface/queries/read-submitted-quotation"
import { OrderEntity } from "@open-base/core/commerce/order/domain/entities/order.entity"
import { ApprovalProcedureValue } from "@open-base/core/commerce/order/domain/values/approval-procedure.value"
import { ApprovedQuotationValue } from "@open-base/core/commerce/order/domain/values/approved-quotation.value"
import { OrderChangeValue } from "@open-base/core/commerce/order/domain/values/order-change.value"

type Deps = Readonly<{
  orderRepository: OrderRepository
  approval: VerifyApprovedSubmission
  readSubmittedQuotation: ReadSubmittedQuotation
  isQuotationCurrent: IsQuotationCurrent
}>

type Props = Readonly<{
  id: string
  expected_revision: 0 | 1
  quotation_id: string
  quotation_revision: number
  application_number: number
  confirmation_reference: string
  status: "cancelled" | "confirmed"
  reason: string
  key: string
  accountId: string
  procedure: string | undefined
  /** 取り消していない案件に割り当てているか。案件は受注を参照する側なので、入口が読んで渡す。 */
  isAllocated: boolean
  at: Date
}>

export class RecordOrder {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = new OrderChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      quotation_id: props.quotation_id,
      quotation_revision: props.quotation_revision,
      application_number: props.application_number,
      confirmation_reference: props.confirmation_reference,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.orderRepository.load(change.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isResultOf(change)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (change.status === "cancelled") {
      const cancelled = loaded.confirmed?.cancel(change)

      if (!cancelled) {
        return new ConflictError("invalid_order_transition")
      }

      if (props.isAllocated) {
        return new ConflictError("order_allocated")
      }

      return this.deps.orderRepository.save(cancelled, props.key)
    }

    if (loaded.confirmed) {
      return new ConflictError("invalid_order_transition")
    }

    if (!props.procedure) {
      return new UnavailableError("order_approval_unavailable")
    }

    const quotation = await this.deps.readSubmittedQuotation.execute({
      id: change.quotationId,
      revision: change.quotationRevision,
    })

    if (!quotation) {
      return new ConflictError("order_approval_invalid")
    }

    const isQuotationCurrent = await this.deps.isQuotationCurrent.execute({
      id: change.quotationId,
      revision: change.quotationRevision,
      today: props.at.toISOString().slice(0, 10),
    })

    if (!isQuotationCurrent) {
      return new ConflictError("order_quotation_outdated")
    }

    const procedure = new ApprovalProcedureValue({ configured: props.procedure }).forCurrency(
      quotation.payload.currency,
    )

    if (!procedure) {
      return new ConflictError("order_approval_invalid")
    }

    const authorization = await this.deps.approval.execute({
      number: change.applicationNumber,
      author: quotation.submittedBy,
      submittedAt: quotation.submittedAt,
      accountId: props.accountId,
      procedure,
      at: props.at,
    })

    if (authorization instanceof UnavailableError) {
      return new UnavailableError("order_approval_unavailable", undefined, { cause: authorization })
    }

    if (authorization instanceof ApplicationError) {
      return new ConflictError("order_approval_invalid", undefined, { cause: authorization })
    }

    const order = OrderEntity.confirm(
      change,
      new ApprovedQuotationValue({ approval: authorization.approval, payload: quotation.payload }),
    )

    if (!order) {
      return new ConflictError("invalid_order_transition")
    }

    return this.deps.orderRepository.save(order, props.key)
  }
}
