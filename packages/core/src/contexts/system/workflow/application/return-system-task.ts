import type { SystemCaseIdValue } from "@open-base/core/system/workflow/domain/values/system-case-id.value"
import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemWorkflowWriter } from "@open-base/core/system/workflow/domain/services/system-workflow-writer.service"
import type { SystemDecisionTaskBundle } from "@open-base/core/system/workflow/domain/values/system-decision-task-bundle.value"
import { HumanAttestationEntity } from "@open-base/core/system/workflow/domain/entities/human-attestation.entity"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"

type Props = Readonly<{
  caseId: SystemCaseIdValue["value"]
  taskKey: string
  round: number
  actorAccountId: AccountIdValue["value"]
  representedAccountId: AccountIdValue["value"]
  delegationId: string | null
  proposalDigest: ProposalDigestValue["value"]
  comment: string | null
  decidedAt: Date
  nextTask: SystemDecisionTaskBundle | null
}>

type Deps = Readonly<{ writer: SystemWorkflowWriter }>

/** Systemタスクを差し戻す。 */
export class ReturnSystemTask {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): ReturnType<SystemWorkflowWriter["decide"]> {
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
