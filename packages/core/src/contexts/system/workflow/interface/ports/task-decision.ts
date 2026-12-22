import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { SystemDecisionTaskBundle } from "@open-base/core/system/workflow/domain/values/workflow/system-decision-task-bundle.value"
import type { ProposalDigest } from "@open-base/core/system/workflow/lib/cases/system-case-reference"
import type { SystemCaseId } from "@open-base/core/system/workflow/lib/cases/system-case"

export type ApproveSystemTaskCommand = Readonly<{
  caseId: SystemCaseId
  taskKey: string
  round: number
  actorAccountId: AccountId
  representedAccountId: AccountId
  delegationId: string | null
  proposalDigest: ProposalDigest
  comment: string | null
  decidedAt: Date
  nextTask: SystemDecisionTaskBundle | null
}>
