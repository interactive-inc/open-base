import { SystemD1WorkflowAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-workflow.adapter"

/** 提案と判断lifecycleを呼び出し側の照合文と同じD1 batchで永続化する書込み口を開く。 */
export function openSystemWorkflow(
  context: ConstructorParameters<typeof SystemD1WorkflowAdapter>[0],
) {
  const target = new SystemD1WorkflowAdapter(context)
  return Object.freeze({
    start: target.start.bind(target),
    prepareStartStatements: target.prepareStartStatements.bind(target),
    cancel: target.cancel.bind(target),
    reassign: target.reassign.bind(target),
    decide: target.decide.bind(target),
  })
}
