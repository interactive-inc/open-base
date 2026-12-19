import { type AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"

export type SystemAttestationView = Readonly<{
  id: string
  taskKey: string
  round: number
  actorAccountId: AccountId
  representedAccountId: AccountId
  delegationId: string | null
  action: "approve" | "reject" | "return"
  comment: string | null
  decidedAt: Date
}>
export type SystemDecisionTaskView = Readonly<{
  key: string
  round: number
  requiredApprovals: number
  requiredParticipants: number
  negativeDecisionRule: "any-reject" | "approval-impossible"
  delegationPolicy: "allowed" | "forbidden"
  returnPolicy: "allowed" | "forbidden"
  openedAt: Date
  dueAt: Date | null
  outcome: "pending" | "approved" | "rejected" | "returned" | "cancelled"
  closedAt: Date | null
}>
