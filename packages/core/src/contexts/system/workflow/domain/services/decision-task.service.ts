import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { DecisionTaskCandidateEntity } from "@open-base/core/system/workflow/domain/entities/decision-task-candidate.entity"
import { DecisionTaskEntity } from "@open-base/core/system/workflow/domain/entities/decision-task.entity"
import type { SystemCaseEntity } from "@open-base/core/system/workflow/domain/entities/system-case.entity"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import type { SystemDecisionTaskBundle } from "@open-base/core/system/workflow/domain/values/system-decision-task-bundle.value"
import type { ResolvedDecisionTask } from "@open-base/core/system/workflow/domain/values/resolved-decision-task.value"

export class DecisionTaskService {
  /** 解決済み候補を検証し、一つのSystem判断Taskへ変換する。 */
  create(
    input: Readonly<{
      task: ResolvedDecisionTask
      caseId: SystemCaseEntity["id"]
      createdByAccountId: AccountIdValue["value"]
      proposalDigest: ProposalDigestValue["value"]
      round?: number
    }>,
  ): SystemDecisionTaskBundle | InvalidSystemWorkflowError {
    const candidates: DecisionTaskCandidateEntity[] = []

    for (const candidateInput of input.task.candidates) {
      const candidate = DecisionTaskCandidateEntity.create(candidateInput)

      if (candidate instanceof InvalidSystemWorkflowError) {
        return candidate
      }

      candidates.push(candidate)
    }

    const excludedAccountIds = [
      ...new Set([input.createdByAccountId, ...input.task.excludedAccountIds]),
    ]

    const task = DecisionTaskEntity.create({
      caseId: input.caseId,
      key: input.task.key,
      round: input.round ?? 1,
      candidateAccountIds: candidates.map((candidate) => candidate.accountId),
      excludedAccountIds,
      requiredApprovals: input.task.requiredApprovals,
      requiredParticipants: input.task.requiredParticipants ?? input.task.requiredApprovals,
      negativeDecisionRule: input.task.negativeDecisionRule ?? "any-reject",
      delegationPolicy: input.task.delegationPolicy ?? "allowed",
      returnPolicy: input.task.returnPolicy ?? "allowed",
      proposalDigest: input.proposalDigest,
      openedAt: input.task.openedAt,
      dueAt: input.task.dueAt,
    })

    if (task instanceof InvalidSystemWorkflowError) {
      return task
    }

    return {
      task,
      candidates,
      exclusions: excludedAccountIds.map((accountId) => ({
        accountId,
        reason: accountId === input.createdByAccountId ? "creator" : "policy",
      })),
    }
  }
}
