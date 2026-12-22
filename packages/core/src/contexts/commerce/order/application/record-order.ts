import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import type { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { OrderEntity } from "@open-base/core/commerce/order/domain/entities/order.entity"
import {
  type ApprovedQuotation,
  ApprovalService,
} from "@open-base/core/commerce/order/domain/services/approval.service"

type Deps = Readonly<{
  requireUnallocated: (id: string) => WriteEffect
  approval: VerifyApprovedSubmission
  onApproved: () => void
  readQuotation: (
    id: string,
    revision: number,
  ) => Promise<{
    current: Readonly<{
      payload: ApprovedQuotation["payload"]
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
    const loaded = await this.deps.orderRepository.load(
      omitKeys(props, ["key", "accountId", "procedure", "at"]),
      props.key,
    )
    const original = loaded.original
    const replay = loaded.replay
    if (replay) {
      const stored = omitKeys(replay.snapshot, ["agreement"])
      return sameJson(stored, omitKeys(props, ["key", "accountId", "procedure", "at"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }
    const references: WriteEffect[] = []
    let approved: ApprovedQuotation | null = null
    if (props.status === "cancelled") {
      references.push(this.deps.requireUnallocated(props.id))
    } else {
      if (!props.procedure) return new UnavailableError("order_approval_unavailable")
      const quotation = await this.deps.readQuotation(props.quotation_id, props.quotation_revision)
      if (!quotation) return new ConflictError("order_approval_invalid")
      const current = quotation.current
      const procedure = new ApprovalService().procedureFor(
        props.procedure,
        current.payload.currency,
      )
      if (!procedure) return new ConflictError("order_approval_invalid")
      const authorization = await this.deps.approval.execute({
        number: props.application_number,
        author: current.submittedBy,
        submittedAt: current.submittedAt,
        accountId: props.accountId,
        procedure,
        at: props.at,
      })
      if (authorization instanceof UnavailableError)
        return new UnavailableError("order_approval_unavailable", undefined, {
          cause: authorization,
        })
      if (authorization instanceof ApplicationError)
        return new ConflictError("order_approval_invalid", undefined, { cause: authorization })
      this.deps.onApproved()
      approved = { approval: authorization.approval, payload: current.payload }
      references.push(authorization.guard, ...quotation.guards())
    }
    const order = OrderEntity.change(
      original,
      omitKeys(props, ["key", "accountId", "procedure", "at"]),
      approved,
    )
    if (!order) return new ConflictError("invalid_order_transition")
    return this.deps.orderRepository.save(order, props.key, references)
  }
}
