import { ApplicationSubjectValue } from "@open-base/core/company/procedure/domain/values/application-subject.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrepareWorkflowCancellation } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-cancellation"
import { PrepareWorkflowDecision } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-decision"
import { PrepareWorkflowStart } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-start"
import { SaveWorkflowCase } from "@open-base/core/approval/workflow/interface/operations/save-workflow-case"
import { FindWorkflowCase } from "@open-base/core/approval/workflow/interface/queries/find-workflow-case"

type StartProps = Omit<
  Parameters<PrepareWorkflowStart["execute"]>[0],
  "previous" | "seriesId" | "subject"
> &
  Partial<Pick<Parameters<PrepareWorkflowStart["execute"]>[0], "seriesId" | "subject">>

type DecisionProps = Omit<Parameters<PrepareWorkflowDecision["execute"]>[0], "workflowCase">

/** 業務の入口と同じ順に、案件を読み、文を作り、一つのバッチで保存する。対象を省くと、会社の申請の案件にする。 */
export function createWorkflowDriver(context: Context) {
  const find = async (caseId: string) => {
    const workflowCase = await new FindWorkflowCase(context).execute({ caseId })
    if (workflowCase === null || workflowCase instanceof Error) {
      throw workflowCase ?? new Error("workflow case missing")
    }
    return workflowCase
  }

  const start = async (
    props: StartProps &
      Readonly<{ previousCaseId?: string; guards?: ReadonlyArray<D1PreparedStatement> }>,
  ) => {
    const previous = props.previousCaseId === undefined ? null : await find(props.previousCaseId)
    const seriesId = previous?.proposal.seriesId ?? props.seriesId ?? crypto.randomUUID()
    const prepared = await new PrepareWorkflowStart(context).execute({
      ...props,
      previous,
      seriesId,
      subject:
        props.subject ??
        new ApplicationSubjectValue({ seriesId, version: (previous?.proposal.version ?? 0) + 1 }),
    })
    if (prepared instanceof Error) {
      return prepared
    }
    const saved = await new SaveWorkflowCase(context).execute({
      before: props.guards,
      statements: prepared.statements,
    })
    if (saved instanceof Error) {
      return saved
    }
    const number = await context.env.DB.prepare(
      "SELECT number FROM system_proposal_numbers WHERE series_id = ?1",
    )
      .bind(prepared.workflowCase.proposal.seriesId)
      .first<number>("number")
    if (number === null) {
      throw new Error("proposal number missing")
    }
    return { number, workflowCase: prepared.workflowCase, proposal: prepared.workflowCase.proposal }
  }

  const decide = async (
    props: DecisionProps &
      Readonly<{
        caseId: string
        guards?: ReadonlyArray<D1PreparedStatement>
        after?: ReadonlyArray<D1PreparedStatement>
      }>,
  ) => {
    const prepared = new PrepareWorkflowDecision(context).execute({
      ...props,
      workflowCase: await find(props.caseId),
    })
    if (prepared instanceof Error) {
      return prepared
    }
    const saved = await new SaveWorkflowCase(context).execute({
      before: props.guards,
      statements: prepared.statements,
      after: props.after,
    })
    if (saved instanceof Error) {
      return saved
    }
    const task = prepared.workflowCase.tasks.find(
      (each) => each.key === props.taskKey && each.round === props.round,
    )
    return {
      caseStatus: prepared.workflowCase.status,
      taskOutcome: task?.outcome ?? "pending",
    }
  }

  const cancel = async (caseId: string, cancelledAt: Date) => {
    const prepared = new PrepareWorkflowCancellation(context).execute({
      workflowCase: await find(caseId),
      cancelledAt,
    })
    return prepared instanceof Error
      ? prepared
      : new SaveWorkflowCase(context).execute({ statements: prepared.statements })
  }

  return { find, start, decide, cancel }
}
