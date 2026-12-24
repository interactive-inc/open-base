import type { Context } from "@open-base/core/lib/database/execution-context"
import { ProposalEntity } from "@open-base/core/system/workflow/domain/entities/proposal.entity"
import { WorkflowCaseEntity } from "@open-base/core/system/workflow/domain/entities/workflow-case.entity"
import type { ResolvedDecisionTask } from "@open-base/core/system/workflow/domain/values/resolved-decision-task.value"
import { SystemCaseIdValue } from "@open-base/core/system/workflow/domain/values/system-case-id.value"
import { WorkflowCaseRepository } from "@open-base/core/system/workflow/infrastructure/repositories/workflow-case.repository"

type Props = Readonly<{
  /** 新しい系列の識別子。再送を見分けるときに渡し、省くと採番する。前の案件を渡したときは使わない。 */
  seriesId?: string
  /** 出し直す前の版の案件。新しく出すときは null。 */
  previous: WorkflowCaseEntity | null
  procedureKey: string
  procedureRevision: number
  body: unknown
  createdByAccountId: string
  createdAt: Date
  firstTask: ResolvedDecisionTask
  /** 業務の側の対象。省くと、提案そのものを対象にする。 */
  subject?: WorkflowCaseEntity["subject"]
}>

/**
 * 提案の版を出し、最初の判断段階を開く文を作る。前の案件を渡すと、同じ系列の次の版にし、判断を待っていれば取り下げる。
 * 文は Drizzle の組み立てのまま返す。業務の文と並べて `SaveWorkflowCase` か自分のバッチで保存する。
 */
export class PrepareWorkflowStart {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const superseded =
      props.previous?.supersede({
        createdByAccountId: props.createdByAccountId,
        at: props.createdAt,
      }) ?? null

    if (superseded instanceof Error) {
      return superseded
    }

    const proposal = await ProposalEntity.create({
      id: this.c.var.uuid(),
      seriesId: superseded?.proposal.seriesId ?? props.seriesId ?? this.c.var.uuid(),
      version: (superseded?.proposal.version ?? 0) + 1,
      procedureKey: props.procedureKey,
      procedureRevision: props.procedureRevision,
      body: props.body,
      createdByAccountId: props.createdByAccountId,
      supersedesProposalId: superseded?.proposal.id ?? null,
      createdAt: props.createdAt,
    })

    if (proposal instanceof Error) {
      return proposal
    }

    const workflowCase = WorkflowCaseEntity.propose({
      id: new SystemCaseIdValue({ value: this.c.var.uuid() }).value,
      proposal,
      subject: props.subject,
      firstTask: props.firstTask,
    })

    if (workflowCase instanceof Error) {
      return workflowCase
    }

    const repository = new WorkflowCaseRepository(this.c)

    return {
      workflowCase,
      statements: [
        ...(superseded === null ? [] : repository.prepareSave(superseded)),
        ...repository.prepareSave(workflowCase),
      ],
    }
  }
}
