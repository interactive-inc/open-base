import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { HumanAttestationEntity } from "@open-base/core/system/workflow/domain/entities/human-attestation.entity"
import type { ProposalEntity } from "@open-base/core/system/workflow/domain/entities/proposal.entity"
import type { SystemCaseEntity } from "@open-base/core/system/workflow/domain/entities/system-case.entity"
import type { SystemDecisionTaskBundle } from "@open-base/core/system/workflow/domain/values/system-decision-task-bundle.value"

/** 提案と判断lifecycleを原子的に永続化するSystem workflowの書込み口。 */
export type SystemWorkflowWriter = Readonly<{
  start(
    input: Readonly<{
      proposal: ProposalEntity
      workflowCase: SystemCaseEntity
      firstTask: SystemDecisionTaskBundle
    }>,
  ): Promise<number | Error>
  decide(
    input: Readonly<{
      attestation: HumanAttestationEntity
      decidedAt: Date
      nextTask: SystemDecisionTaskBundle | null
    }>,
  ): Promise<
    | Readonly<{
        caseStatus: "pending" | "approved" | "rejected" | "returned"
        taskOutcome: "pending" | "approved" | "rejected" | "returned"
      }>
    | Error
  >
  cancel(
    input: Readonly<{
      number: number
      createdByAccountId: AccountIdValue["value"]
      cancelledAt: Date
    }>,
  ): Promise<true | Error>
  reassign(
    input: Readonly<{
      caseId: string
      taskKey: string
      round: number
      reassignedAt: Date
      replacement: SystemDecisionTaskBundle
    }>,
  ): Promise<true | Error>
}>
