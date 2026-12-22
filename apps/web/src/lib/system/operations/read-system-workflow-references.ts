import { createContext } from "@open-base/core/lib/database/execution-context"
import { ReadSystemWorkflowReferences } from "@open-base/core/system/workflow/interface/queries/read-system-workflow-references"

/** Accountが参加したSystem workflowの最小参照情報を、保存schemaを漏らさずまとめて読む。 */
export function readSystemWorkflowReferences(
  context: ConstructorParameters<typeof ReadSystemWorkflowReferences>[0],
  ...input: Parameters<ReadSystemWorkflowReferences["readSystemWorkflowReferences"]>
): ReturnType<ReadSystemWorkflowReferences["readSystemWorkflowReferences"]> {
  return new ReadSystemWorkflowReferences(createContext(context)).readSystemWorkflowReferences(
    ...input,
  )
}
