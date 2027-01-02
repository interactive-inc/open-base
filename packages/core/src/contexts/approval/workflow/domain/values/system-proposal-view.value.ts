import type { SystemCaseIdValue } from "@open-base/core/approval/workflow/domain/values/system-case-id.value"
import type { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"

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
  createdByAccountId: AccountIdValue["value"]
  createdAt: Date
  caseId: SystemCaseIdValue["value"]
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
