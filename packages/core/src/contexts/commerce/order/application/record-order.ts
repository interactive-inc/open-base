import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import type { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { OrderEntity } from "@open-base/core/commerce/order/domain/entities/order.entity"
import { ApprovalProcedureValue } from "@open-base/core/commerce/order/domain/values/approval-procedure.value"
import { ApprovedQuotationValue } from "@open-base/core/commerce/order/domain/values/approved-quotation.value"
import { OrderChangeValue } from "@open-base/core/commerce/order/domain/values/order-change.value"

type Deps = Readonly<{
  requireUnallocated: (id: string) => WriteEffect
  approval: VerifyApprovedSubmission
  onApproved: () => void
  readQuotation: (
    id: string,
    revision: number,
  ) => Promise<{
    current: Readonly<{
      payload: Readonly<{
        quotation_id: string
        quotation_revision: number
        currency: string
        total_minor: number
        quotation_terms: string
      }>
      submittedBy: string
      submittedAt: string
    }>
    guards: () => readonly WriteEffect[]
  } | null>
  orderRepository: OrderRepository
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
    if (loaded.replay)
      return loaded.replay.isResultOf(change)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")

    if (change.status === "cancelled") {
      const cancelled = loaded.confirmed?.cancel(change)
      if (!cancelled) return new ConflictError("invalid_order_transition")
      return this.deps.orderRepository.save(cancelled, props.key, [
        this.deps.requireUnallocated(change.id),
      ])
    }

    if (loaded.confirmed) return new ConflictError("invalid_order_transition")
    if (!props.procedure) return new UnavailableError("order_approval_unavailable")
    const quotation = await this.deps.readQuotation(change.quotationId, change.quotationRevision)
    if (!quotation) return new ConflictError("order_approval_invalid")
    const current = quotation.current
    const procedure = new ApprovalProcedureValue({ configured: props.procedure }).forCurrency(
      current.payload.currency,
    )
    if (!procedure) return new ConflictError("order_approval_invalid")
    const authorization = await this.deps.approval.execute({
      number: change.applicationNumber,
      author: current.submittedBy,
      submittedAt: current.submittedAt,
      accountId: props.accountId,
      procedure,
      at: props.at,
    })
    if (authorization instanceof UnavailableError)
      return new UnavailableError("order_approval_unavailable", undefined, { cause: authorization })
    if (authorization instanceof ApplicationError)
      return new ConflictError("order_approval_invalid", undefined, { cause: authorization })
    this.deps.onApproved()
    const order = OrderEntity.confirm(
      change,
      new ApprovedQuotationValue({ approval: authorization.approval, payload: current.payload }),
    )
    if (!order) return new ConflictError("invalid_order_transition")
    return this.deps.orderRepository.save(order, props.key, [
      authorization.guard,
      ...quotation.guards(),
    ])
  }
}
