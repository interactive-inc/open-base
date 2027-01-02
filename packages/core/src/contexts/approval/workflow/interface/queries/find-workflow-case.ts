import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemCaseIdValue } from "@open-base/core/approval/workflow/domain/values/system-case-id.value"
import { WorkflowCaseRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/workflow-case.repository"

type Props = Readonly<{ caseId: string }>

/**
 * 案件を、提案の版、判断段階、判断、実行の許可と一緒に読む。`PrepareWorkflow*` へ渡す案件はここで読む。
 * 無い案件と、識別子の形をしていない値には null を返す。
 */
export class FindWorkflowCase {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    return SystemCaseIdValue.isValid(props.caseId)
      ? new WorkflowCaseRepository(this.c).find(props.caseId)
      : null
  }
}
