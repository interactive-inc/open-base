import type { Context } from "@open-base/core/lib/database/execution-context"
import type {
  SystemWorkflowDecisionResult,
  SystemWorkflowWriter,
} from "@open-base/core/system/workflow/interface/ports/system-workflow-writer"
import { HumanAttestationEntity } from "@open-base/core/system/workflow/domain/entities/human-attestation.entity"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import type { ApproveSystemTaskCommand } from "@open-base/core/system/workflow/interface/ports/task-decision"

type Deps = Readonly<{ writer: SystemWorkflowWriter }>

type Props = Readonly<{
  caseId: ApproveSystemTaskCommand["caseId"]
  taskKey: string
  round: number
  actorAccountId: ApproveSystemTaskCommand["actorAccountId"]
  representedAccountId: ApproveSystemTaskCommand["representedAccountId"]
  delegationId: string | null
  proposalDigest: ApproveSystemTaskCommand["proposalDigest"]
  comment: string | null
  decidedAt: Date
  nextTask: ApproveSystemTaskCommand["nextTask"]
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
