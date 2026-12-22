import type { ReadSystemApprovalEvidence } from "@open-base/core/system/workflow/interface/operations/read-system-approval-evidence"
import type { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"
import type { Context, WriteEffect } from "@open-base/core/lib/database/execution-context"
import { omitKeys, sameJson } from "@open-base/core/lib/object/utils"
import { OrderEntity } from "@open-base/core/commerce/order/domain/entities/order.entity"
import type { ApprovalEvidence } from "@open-base/core/commerce/order/domain/services/approval.service"

type Deps = Readonly<{
  requireUnallocated: (id: string) => WriteEffect
  approvalEvidence: ReadSystemApprovalEvidence
  readQuotation: (
    id: string,
    revision: number,
  ) => Promise<{
    current: ApprovalEvidence["current"]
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
        : "idempotency_key_reused"
    }
    const references: WriteEffect[] = []
    let evidence: ApprovalEvidence | null = null
    if (props.status === "cancelled") {
      references.push(this.deps.requireUnallocated(props.id))
    } else {
      if (!props.procedure) return "order_approval_unavailable"
      const quotation = await this.deps.readQuotation(props.quotation_id, props.quotation_revision)
      if (!quotation) return "order_approval_invalid"
      const approval = await this.deps.approvalEvidence.execute({
        number: props.application_number,
        accountId: props.accountId,
        at: props.at,
      })
      if (approval === "approval_unavailable") return "order_approval_unavailable"
      if (approval === "approval_invalid") return "order_approval_invalid"
      evidence = {
        procedure: props.procedure,
        current: quotation.current,
        proposal: approval.proposal,
        decisions: approval.decisions,
      }
      references.push(approval.guard, ...quotation.guards())
    }
    const order = OrderEntity.change(
      original,
      omitKeys(props, ["key", "accountId", "procedure", "at"]),
      evidence,
    )
    if (!order) return "invalid_order_transition"
    return this.deps.orderRepository.save(order, props.key, references)
  }
}
