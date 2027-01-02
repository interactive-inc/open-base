import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WorkflowCaseEntity } from "@open-base/core/approval/workflow/domain/entities/workflow-case.entity"
import { WorkflowCaseRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/workflow-case.repository"

type Props = Readonly<{
  workflowCase: WorkflowCaseEntity
  operationKey: string
  accountId: string
  executedAt: Date
}>

/** 出してある許可を本人が使い、案件を実行済みにする文を作る。業務の実行の文と同じバッチに並べる。 */
export class PrepareWorkflowExecution {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  execute(props: Props) {
    const workflowCase = props.workflowCase.useExecution({
      operationKey: props.operationKey,
      accountId: props.accountId,
      at: props.executedAt,
    })

    return workflowCase instanceof Error
      ? workflowCase
      : { workflowCase, statements: new WorkflowCaseRepository(this.c).prepareSave(workflowCase) }
  }
}
