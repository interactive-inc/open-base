import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import {
  type StartSystemProcedureTask,
  DecisionTaskService,
} from "@open-base/core/system/workflow/domain/services/decision-task.service"
import {
  InvalidSystemProposalError,
  InvalidSystemWorkflowError,
} from "@open-base/core/system/workflow/domain/errors"
import { ProposalEntity } from "@open-base/core/system/workflow/domain/entities/proposal.entity"
import {
  type ProposalId,
  createProposalId,
} from "@open-base/core/system/workflow/lib/cases/proposal-id"
import type { SystemCaseReference } from "@open-base/core/system/workflow/lib/cases/system-case-reference"
import { SystemCaseEntity } from "@open-base/core/system/workflow/domain/entities/system-case.entity"
import {
  type SystemCaseId,
  createSystemCaseId,
} from "@open-base/core/system/workflow/lib/cases/system-case"
import type { SystemWorkflowWriter } from "@open-base/core/system/workflow/interface/ports/system-workflow-writer"

const decisionTaskService = new DecisionTaskService()

type Deps = Readonly<{
  writer: SystemWorkflowWriter
  createProposalId?: () => ProposalId
  createSystemCaseId?: () => SystemCaseId
}>

type Props = Readonly<{
  seriesId: string
  version: number
  procedureKey: string
  procedureRevision: number
  body: unknown
  createdByAccountId: AccountId
  supersedesProposalId: string | null
  createdAt: Date
  firstTask: StartSystemProcedureTask
  subject?: SystemCaseReference
}>

export type StartSystemProcedureCommand = Props

type StartedSystemProcedure = Readonly<{
  number: number
  proposal: ProposalEntity
  workflowCase: SystemCaseEntity
}>

/** 提案、Case、最初の判断Taskを検証後に一つのSystem transactionで開始する。 */
export class StartSystemProcedure {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<
    StartedSystemProcedure | InvalidSystemProposalError | InvalidSystemWorkflowError | Error
  > {
    const proposalId = this.deps.createProposalId?.() ?? createProposalId(this.c.var.uuid())
    const workflowCaseId = this.deps.createSystemCaseId?.() ?? createSystemCaseId(this.c.var.uuid())

    const proposal = await ProposalEntity.create({
      id: proposalId,
      seriesId: props.seriesId,
      version: props.version,
      procedureKey: props.procedureKey,
      procedureRevision: props.procedureRevision,
      body: props.body,
      createdByAccountId: props.createdByAccountId,
      supersedesProposalId: props.supersedesProposalId,
      createdAt: props.createdAt,
    })

    if (proposal instanceof InvalidSystemProposalError) {
      return proposal
    }

    const workflowCase = SystemCaseEntity.create({
      id: workflowCaseId,
      subject: props.subject ?? {
        context: "system",
        kind: "proposal",
        id: proposal.seriesId,
        version: String(proposal.version),
      },
      proposalDigest: proposal.digest,
      createdByAccountId: proposal.createdByAccountId,
      status: "pending",
      createdAt: props.createdAt,
      updatedAt: props.createdAt,
    })

    if (workflowCase instanceof InvalidSystemWorkflowError) {
      return workflowCase
    }

    const firstTask = decisionTaskService.create({
      task: props.firstTask,
      caseId: workflowCase.id,
      createdByAccountId: workflowCase.createdByAccountId,
      proposalDigest: proposal.digest,
    })

    if (firstTask instanceof InvalidSystemWorkflowError) {
      return firstTask
    }

    if (firstTask.task.openedAt.getTime() < props.createdAt.getTime()) {
      return new InvalidSystemWorkflowError("invalid_chronology")
    }

    const persisted = await this.deps.writer.start({
      proposal,
      workflowCase,
      firstTask,
    })

    return persisted instanceof Error ? persisted : { number: persisted, proposal, workflowCase }
  }
}
