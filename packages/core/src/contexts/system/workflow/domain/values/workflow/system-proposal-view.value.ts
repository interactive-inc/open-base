import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { ProposalDigest } from "@open-base/core/system/workflow/lib/cases/system-case-reference"

export type SystemProposalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "returned"
  | "cancelled"
  | "executed"

/** Systemの判断正本から読んだ提案の版と、その案件・判断Taskの現在状態。 */
export type SystemProposalView = Readonly<{
  number: number
  proposalId: string
  supersedesProposalId: string | null
  seriesId: string
  version: number
  procedureKey: string
  procedureRevision: number
  procedureNumber: number
  title: string
  category: string
  description: string | null
  inputSchemaJson: string
  decisionPolicyJson: string
  completionOperationKey: string | null
  bodyJson: string
  digest: ProposalDigest
  createdByAccountId: AccountId
  createdAt: Date
  caseId: string
  status: SystemProposalStatus
  updatedAt: Date
  currentTaskKey: string | null
  currentTaskRound: number | null
  currentTaskOpenedAt: Date | null
  currentTaskDueAt: Date | null
  lastTaskKey: string
  lastTaskRound: number
  lastTaskOutcome: "pending" | "approved" | "rejected" | "returned" | "cancelled"
}>
