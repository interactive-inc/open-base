import { agreementSchema } from "@open-base/core/commerce/order/domain/agreement"
import type { OrderCommand } from "@open-base/core/commerce/order/domain/order-command"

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

export function approvedAgreement(
  order: OrderCommand,
  { procedure, current, proposal, decisions }: ApprovalEvidence,
) {
  if (
    proposal.number !== order.application_number ||
    current.payload.quotation_id !== order.quotation_id ||
    current.payload.quotation_revision !== order.quotation_revision ||
    !Number.isFinite(current.submittedAt.getTime()) ||
    !Number.isFinite(proposal.createdAt.getTime()) ||
    proposal.status !== "approved" ||
    proposal.lastTaskOutcome !== "approved" ||
    proposal.createdAt < current.submittedAt ||
    proposal.createdByAccountId !== current.submittedBy ||
    procedure !==
      `${proposal.procedureKey}@${proposal.procedureRevision}:${current.payload.currency}`
  )
    return null
  const body: unknown = JSON.parse(proposal.bodyJson)
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== Object.keys(current.payload).length ||
    !Object.entries(current.payload).every(
      ([key, value]) => Object.hasOwn(body, key) && Reflect.get(body, key) === value,
    )
  )
    return null
  if (
    !decisions.some(
      (d) =>
        d.taskKey === proposal.lastTaskKey &&
        d.round === proposal.lastTaskRound &&
        d.action === "approve" &&
        d.actorAccountId !== current.submittedBy &&
        d.representedAccountId !== current.submittedBy,
    )
  )
    return null

  const agreement = agreementSchema.parse(JSON.parse(current.payload.quotation_terms))
  return agreement.currency === current.payload.currency &&
    agreement.total_minor === current.payload.total_minor
    ? agreement
    : null
}
