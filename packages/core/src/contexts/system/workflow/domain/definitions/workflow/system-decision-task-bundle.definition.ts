import type { DecisionTaskCandidateEntity } from "@open-base/core/system/workflow/domain/entities/decision-task-candidate.entity"
import type { DecisionTaskEntity } from "@open-base/core/system/workflow/domain/entities/decision-task.entity"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"

export type SystemDecisionTaskExclusion = Readonly<{
  accountId: AccountId
  reason: "creator" | "subject" | "policy"
}>

/** 一つの判断Taskと、その候補・除外根拠を同じ永続化境界へ渡すDomain snapshot。 */
export type SystemDecisionTaskBundle = Readonly<{
  task: DecisionTaskEntity
  candidates: ReadonlyArray<DecisionTaskCandidateEntity>
  exclusions: ReadonlyArray<SystemDecisionTaskExclusion>
}>
