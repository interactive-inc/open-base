import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApproveSystemTask } from "@open-base/core/system/workflow/application/workflow/approve-system-task"
import { RejectSystemTask } from "@open-base/core/system/workflow/application/workflow/reject-system-task"
import { ReturnSystemTask } from "@open-base/core/system/workflow/application/workflow/return-system-task"
import type { SystemWorkflowWriter } from "@open-base/core/system/workflow/interface/ports/system-workflow-writer"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { SystemDecisionTaskBundle } from "@open-base/core/system/workflow/domain/values/workflow/system-decision-task-bundle.value"
import type { ProposalDigest } from "@open-base/core/system/workflow/lib/cases/system-case-reference"
import type { SystemCaseId } from "@open-base/core/system/workflow/lib/cases/system-case"

export type ApproveSystemTaskCommand = Readonly<{
  caseId: SystemCaseId
  taskKey: string
  round: number
  actorAccountId: AccountId
  representedAccountId: AccountId
  delegationId: string | null
  proposalDigest: ProposalDigest
  comment: string | null
  decidedAt: Date
  nextTask: SystemDecisionTaskBundle | null
}>

type Props = Readonly<{
  writer: SystemWorkflowWriter
  action: "approve" | "reject" | "return"
  command: ApproveSystemTaskCommand
}>

export class DecideWorkflowTask {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    switch (props.action) {
      case "approve":
        return new ApproveSystemTask(this.c, { writer: props.writer }).execute(props.command)
      case "reject":
        return new RejectSystemTask(this.c, { writer: props.writer }).execute(props.command)
      case "return":
        return new ReturnSystemTask(this.c, { writer: props.writer }).execute(props.command)
    }
  }
}
