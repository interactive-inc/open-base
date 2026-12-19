import { ApproveSystemTask } from "@open-base/core/system/workflow/application/workflow/approve-system-task"
import { RejectSystemTask } from "@open-base/core/system/workflow/application/workflow/reject-system-task"
import { ReturnSystemTask } from "@open-base/core/system/workflow/application/workflow/return-system-task"
import type { SystemWorkflowWriter } from "@open-base/core/system/workflow/domain/definitions/workflow/system-workflow-writer.definition"
import type { ApproveSystemTaskCommand } from "@open-base/core/system/workflow/interface/ports/task-decision"

export function decideWorkflowTask(
  action: "approve" | "reject" | "return",
  writer: SystemWorkflowWriter,
  command: ApproveSystemTaskCommand,
) {
  switch (action) {
    case "approve":
      return new ApproveSystemTask(writer).execute(command)
    case "reject":
      return new RejectSystemTask(writer).execute(command)
    case "return":
      return new ReturnSystemTask(writer).execute(command)
  }
}
