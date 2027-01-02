import type { Context } from "@open-base/core/lib/database/execution-context"
import { HumanAttestationEntity } from "@open-base/core/approval/workflow/domain/entities/human-attestation.entity"
import type { WorkflowCaseEntity } from "@open-base/core/approval/workflow/domain/entities/workflow-case.entity"
import type { ResolvedDecisionTask } from "@open-base/core/approval/workflow/domain/values/resolved-decision-task.value"
import { WorkflowCaseRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/workflow-case.repository"

type Props = Readonly<{
  workflowCase: WorkflowCaseEntity
  /** 判断する人が見た段階。 */
  taskKey: string
  round: number
  actorAccountId: string
  /** 代理でなければ、判断する本人。 */
  representedAccountId: string
  delegationId: string | null
  action: "approve" | "reject" | "return"
  comment: string | null
  decidedAt: Date
  /** 承認で閉じたら開く段階。最後の段階なら null。決められなかった失敗も渡せ、承認で閉じるときだけ断る。 */
  nextTask: ResolvedDecisionTask | Error | null
}>

/**
 * 判断を一つ足し、段階と案件の結果を決める文を作る。誰が判断できるかは、資格を持つ業務が確かめてから渡す。
 * 結果は返す案件の `status` と `pendingTask` で分かる。
 */
export class PrepareWorkflowDecision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  execute(props: Props) {
    const attestation = HumanAttestationEntity.create({
      id: this.c.var.uuid(),
      actorAccountId: props.actorAccountId,
      representedAccountId: props.representedAccountId,
      delegationId: props.delegationId,
      action: props.action,
      comment: props.comment,
      decidedAt: props.decidedAt,
    })

    if (attestation instanceof Error) {
      return attestation
    }

    const workflowCase = props.workflowCase.decide({
      taskKey: props.taskKey,
      round: props.round,
      attestation,
      nextTask: props.nextTask,
    })

    return workflowCase instanceof Error
      ? workflowCase
      : { workflowCase, statements: new WorkflowCaseRepository(this.c).prepareSave(workflowCase) }
  }
}
