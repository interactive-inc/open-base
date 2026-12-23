import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { SystemWorkflowWriter } from "@open-base/core/system/workflow/domain/services/system-workflow-writer.service"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { DecisionTaskService } from "@open-base/core/system/workflow/domain/services/decision-task.service"
import type { ResolvedDecisionTask } from "@open-base/core/system/workflow/domain/values/resolved-decision-task.value"
import {
  InvalidSystemProposalError,
  InvalidSystemWorkflowError,
} from "@open-base/core/system/workflow/domain/errors"
import { ProposalEntity } from "@open-base/core/system/workflow/domain/entities/proposal.entity"
import { SystemCaseEntity } from "@open-base/core/system/workflow/domain/entities/system-case.entity"

const decisionTaskService = new DecisionTaskService()

type Deps = Readonly<{ writer: SystemWorkflowWriter }>

type Props = Readonly<{
  seriesId: string
  version: number
  procedureKey: string
  procedureRevision: number
  body: unknown
  createdByAccountId: AccountIdValue["value"]
  supersedesProposalId: string | null
  createdAt: Date
  firstTask: ResolvedDecisionTask
  subject?: SystemCaseEntity["subject"]
}>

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
    const proposalId = this.c.var.uuid()
    const workflowCaseId = this.c.var.uuid()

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
