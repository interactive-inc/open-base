import { ApproveSystemTask } from "@/contexts/system/workflow/application/workflow/approve-system-task"
import { RejectSystemTask } from "@/contexts/system/workflow/application/workflow/reject-system-task"
import { ReturnSystemTask } from "@/contexts/system/workflow/application/workflow/return-system-task"
import type { SystemWorkflowWriter } from "@/contexts/system/workflow/domain/definitions/workflow/system-workflow-writer.definition"
import type { ApproveSystemTaskCommand } from "@/contexts/system/workflow/interface/ports/task-decision"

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
