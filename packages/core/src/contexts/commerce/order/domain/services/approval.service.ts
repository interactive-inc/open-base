import { agreementRules } from "@open-base/core/commerce/order/lib/agreement-rules"
import type { OrderCommand } from "@open-base/core/commerce/order/domain/values/order-change.value"

export type ApprovalEvidence = {
  procedure: string
  current: {
    submittedBy: string
    submittedAt: Date
    payload: {
      quotation_id: string
      quotation_revision: number
      currency: string
      total_minor: number
      quotation_terms: string
    }
  }
  proposal: {
    number: number
    status: string
    lastTaskOutcome: string
    createdAt: Date
    createdByAccountId: string
    procedureKey: string
    procedureRevision: number
    bodyJson: string
    lastTaskKey: string
    lastTaskRound: number
  }
  decisions: readonly {
    taskKey: string
    round: number
    action: string
    actorAccountId: string
    representedAccountId: string
  }[]
}

export class ApprovalService {
  approvedAgreement(order: OrderCommand, item: ApprovalEvidence) {
    if (
      item.proposal.number !== order.application_number ||
      item.current.payload.quotation_id !== order.quotation_id ||
      item.current.payload.quotation_revision !== order.quotation_revision ||
      !Number.isFinite(item.current.submittedAt.getTime()) ||
      !Number.isFinite(item.proposal.createdAt.getTime()) ||
      item.proposal.status !== "approved" ||
      item.proposal.lastTaskOutcome !== "approved" ||
      item.proposal.createdAt < item.current.submittedAt ||
      item.proposal.createdByAccountId !== item.current.submittedBy ||
      item.procedure !==
        `${item.proposal.procedureKey}@${item.proposal.procedureRevision}:${item.current.payload.currency}`
    )
      return null
    const body: unknown = JSON.parse(item.proposal.bodyJson)
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length !== Object.keys(item.current.payload).length ||
      !Object.entries(item.current.payload).every(
        (entry) => Object.hasOwn(body, entry[0]) && Reflect.get(body, entry[0]) === entry[1],
      )
    )
      return null
    if (
      !item.decisions.some(
        (d) =>
          d.taskKey === item.proposal.lastTaskKey &&
          d.round === item.proposal.lastTaskRound &&
          d.action === "approve" &&
          d.actorAccountId !== item.current.submittedBy &&
          d.representedAccountId !== item.current.submittedBy,
      )
    )
      return null

    const agreement = agreementRules.schema.parse(JSON.parse(item.current.payload.quotation_terms))
    return agreement.currency === item.current.payload.currency &&
      agreement.total_minor === item.current.payload.total_minor
      ? agreement
      : null
  }
}
