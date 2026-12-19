import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { SystemDecisionTaskBundle } from "@open-base/core/system/workflow/domain/definitions/workflow/system-decision-task-bundle.definition"
import type { ProposalDigest } from "@open-base/core/system/workflow/domain/schemas/workflow/system-case-reference.schema"
import type { SystemCaseId } from "@open-base/core/system/workflow/domain/schemas/workflow/system-case.schema"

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
