import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type {
  SystemWorkflowDecisionResult,
  SystemWorkflowWriter,
} from "@open-base/core/system/workflow/interface/ports/system-workflow-writer"
import type { SystemDecisionTaskBundle } from "@open-base/core/system/workflow/domain/values/workflow/system-decision-task-bundle.value"
import { HumanAttestationEntity } from "@open-base/core/system/workflow/domain/entities/human-attestation.entity"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import type { ProposalDigest } from "@open-base/core/system/workflow/lib/cases/system-case-reference"
import type { SystemCaseId } from "@open-base/core/system/workflow/lib/cases/system-case"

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

export type ReturnSystemTaskCommand = Props
type Deps = Readonly<{ writer: SystemWorkflowWriter }>

/** Systemタスクを差し戻す。 */
export class ReturnSystemTask {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<SystemWorkflowDecisionResult | InvalidSystemWorkflowError | Error> {
    if (props.nextTask !== null) {
      return new InvalidSystemWorkflowError("invalid_transition")
    }

    const attestation = HumanAttestationEntity.create({
      id: this.c.var.uuid(),
      caseId: props.caseId,
      taskKey: props.taskKey,
      round: props.round,
      actorAccountId: props.actorAccountId,
      representedAccountId: props.representedAccountId,
      delegationId: props.delegationId,
      action: "return",
      proposalDigest: props.proposalDigest,
      comment: props.comment,
      decidedAt: props.decidedAt,
    })

    if (attestation instanceof InvalidSystemWorkflowError) return attestation

    return this.deps.writer.decide({
      attestation,
      decidedAt: props.decidedAt,
      nextTask: props.nextTask,
    })
  }
}
