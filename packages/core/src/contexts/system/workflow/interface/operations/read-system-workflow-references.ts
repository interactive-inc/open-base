import { ReadSystemWorkflowReferencesAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/read-system-workflow-references.adapter"

export function readSystemWorkflowReferences(
  context: ConstructorParameters<typeof ReadSystemWorkflowReferencesAdapter>[0],
  ...input: Parameters<ReadSystemWorkflowReferencesAdapter["readSystemWorkflowReferences"]>
): ReturnType<ReadSystemWorkflowReferencesAdapter["readSystemWorkflowReferences"]> {
  return new ReadSystemWorkflowReferencesAdapter(context).readSystemWorkflowReferences(...input)
}
