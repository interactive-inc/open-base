import type { Context } from "@open-base/core/lib/database/execution-context"
import { ExecutionGrantEntity } from "@open-base/core/approval/workflow/domain/entities/execution-grant.entity"
import type { WorkflowCaseEntity } from "@open-base/core/approval/workflow/domain/entities/workflow-case.entity"
import { WorkflowCaseRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/workflow-case.repository"

type Props = Readonly<{
  workflowCase: WorkflowCaseEntity
  operationKey: string
  grantedToAccountId: string
  grantedAt: Date
  expiresAt: Date
}>

/**
 * 承認した案件に、一人が一回だけ使える期限付きの実行の許可を出す文を作る。承認した判断と同じバッチで出し、後で本人が
 * `PrepareWorkflowExecution` で使える。
 */
export class PrepareWorkflowGrant {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  execute(props: Props) {
    const grant = ExecutionGrantEntity.create({
      id: this.c.var.uuid(),
      operationKey: props.operationKey,
      grantedToAccountId: props.grantedToAccountId,
      grantedAt: props.grantedAt,
      expiresAt: props.expiresAt,
    })

    const workflowCase = grant instanceof Error ? grant : props.workflowCase.grantExecution(grant)

    return workflowCase instanceof Error
      ? workflowCase
      : { workflowCase, statements: new WorkflowCaseRepository(this.c).prepareSave(workflowCase) }
  }
}
