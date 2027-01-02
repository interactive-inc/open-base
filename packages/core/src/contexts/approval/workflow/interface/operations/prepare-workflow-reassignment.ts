import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WorkflowCaseEntity } from "@open-base/core/approval/workflow/domain/entities/workflow-case.entity"
import type { ResolvedDecisionTask } from "@open-base/core/approval/workflow/domain/values/resolved-decision-task.value"
import { WorkflowCaseRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/workflow-case.repository"

type Props = Readonly<{
  workflowCase: WorkflowCaseEntity
  candidates: ResolvedDecisionTask["candidates"]
  excludedAccountIds: ResolvedDecisionTask["excludedAccountIds"]
  reassignedAt: Date
}>

/** まだ誰も判断していない段階を閉じ、必要な人数と規則を変えずに、別の候補で次の回を開く文を作る。 */
export class PrepareWorkflowReassignment {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  execute(props: Props) {
    const workflowCase = props.workflowCase.reassign({
      candidates: props.candidates,
      excludedAccountIds: props.excludedAccountIds,
      at: props.reassignedAt,
    })

    return workflowCase instanceof Error
      ? workflowCase
      : { workflowCase, statements: new WorkflowCaseRepository(this.c).prepareSave(workflowCase) }
  }
}
