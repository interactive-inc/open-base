import type { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import type { AccountId } from "@open-base/core/system/identity/domain/values/account-id.value"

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
  digest: ProposalDigestValue["value"]
  createdByAccountId: AccountId
  createdAt: Date
  caseId: string
  status: "pending" | "approved" | "rejected" | "returned" | "cancelled" | "executed"
  updatedAt: Date
  currentTaskKey: string | null
  currentTaskRound: number | null
  currentTaskOpenedAt: Date | null
  currentTaskDueAt: Date | null
  lastTaskKey: string
  lastTaskRound: number
  lastTaskOutcome: "pending" | "approved" | "rejected" | "returned" | "cancelled"
}>
