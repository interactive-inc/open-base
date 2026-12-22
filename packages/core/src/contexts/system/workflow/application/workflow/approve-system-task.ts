import type { Context } from "@open-base/core/lib/database/execution-context"
import type {
  SystemWorkflowDecisionResult,
  SystemWorkflowWriter,
} from "@open-base/core/system/workflow/interface/ports/system-workflow-writer"
import { HumanAttestationEntity } from "@open-base/core/system/workflow/domain/entities/human-attestation.entity"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { SystemDecisionTaskBundle } from "@open-base/core/system/workflow/domain/values/workflow/system-decision-task-bundle.value"
import type { ProposalDigest } from "@open-base/core/system/workflow/lib/cases/system-case-reference"
import type { SystemCaseId } from "@open-base/core/system/workflow/lib/cases/system-case"

type Deps = Readonly<{ writer: SystemWorkflowWriter }>

type Props = Readonly<{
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

/** Systemタスクを承認する。 */
export class ApproveSystemTask {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<SystemWorkflowDecisionResult | InvalidSystemWorkflowError | Error> {
    const attestation = HumanAttestationEntity.create({
      id: this.c.var.uuid(),
      caseId: props.caseId,
      taskKey: props.taskKey,
      round: props.round,
      actorAccountId: props.actorAccountId,
      representedAccountId: props.representedAccountId,
      delegationId: props.delegationId,
      action: "approve",
      proposalDigest: props.proposalDigest,
      comment: props.comment,
      decidedAt: props.decidedAt,
    })

    if (attestation instanceof InvalidSystemWorkflowError) {
      return attestation
    }

    return this.deps.writer.decide({
      attestation,
      decidedAt: props.decidedAt,
      nextTask: props.nextTask,
    })
  }
}
