import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WorkflowCaseEntity } from "@open-base/core/approval/workflow/domain/entities/workflow-case.entity"
import { WorkflowCaseRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/workflow-case.repository"

type Props = Readonly<{ workflowCase: WorkflowCaseEntity; cancelledAt: Date }>

/** 提案の本文と判断の記録を消さずに、判断を待つ案件だけを取り下げる文を作る。 */
export class PrepareWorkflowCancellation {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  execute(props: Props) {
    const workflowCase = props.workflowCase.cancel(props.cancelledAt)

    return workflowCase instanceof Error
      ? workflowCase
      : { workflowCase, statements: new WorkflowCaseRepository(this.c).prepareSave(workflowCase) }
  }
}
