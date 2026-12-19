import type {
  SystemWorkflowDecisionResult,
  SystemWorkflowWriter,
} from "@open-base/core/system/workflow/domain/definitions/workflow/system-workflow-writer.definition"
import { HumanAttestationEntity } from "@open-base/core/system/workflow/domain/entities/human-attestation.entity"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import type { ApproveSystemTaskCommand } from "@open-base/core/system/workflow/interface/ports/task-decision"

type Context = SystemWorkflowWriter

/** Systemタスクを承認する。 */
export class ApproveSystemTask {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    command: ApproveSystemTaskCommand,
  ): Promise<SystemWorkflowDecisionResult | InvalidSystemWorkflowError | Error> {
    const attestation = HumanAttestationEntity.create({
      id: crypto.randomUUID(),
      caseId: command.caseId,
      taskKey: command.taskKey,
      round: command.round,
      actorAccountId: command.actorAccountId,
      representedAccountId: command.representedAccountId,
      delegationId: command.delegationId,
      action: "approve",
      proposalDigest: command.proposalDigest,
      comment: command.comment,
      decidedAt: command.decidedAt,
    })

    if (attestation instanceof InvalidSystemWorkflowError) return attestation

    return this.c.decide({
      attestation,
      decidedAt: command.decidedAt,
      nextTask: command.nextTask,
    })
  }
}
