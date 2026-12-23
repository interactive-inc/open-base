import type { SystemWorkflowWriter } from "@open-base/core/system/workflow/domain/services/system-workflow-writer.service"
import type { SystemCaseId } from "@open-base/core/system/workflow/domain/values/system-case-id.value"
import type { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApproveSystemTask } from "@open-base/core/system/workflow/application/approve-system-task"
import { RejectSystemTask } from "@open-base/core/system/workflow/application/reject-system-task"
import { ReturnSystemTask } from "@open-base/core/system/workflow/application/return-system-task"
import type { AccountId } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { SystemDecisionTaskBundle } from "@open-base/core/system/workflow/domain/values/system-decision-task-bundle.value"

type ApproveSystemTaskCommand = Readonly<{
  caseId: SystemCaseId
  taskKey: string
  round: number
  actorAccountId: AccountId
  representedAccountId: AccountId
  delegationId: string | null
  proposalDigest: ProposalDigestValue["value"]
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
