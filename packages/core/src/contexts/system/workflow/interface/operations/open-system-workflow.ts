import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemD1WorkflowAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-workflow.adapter"

/** 提案と判断lifecycleを呼び出し側の照合文と同じD1 batchで永続化する書込み口を開く。 */
export const OpenSystemWorkflow: new (c: Context) => {
  readonly withGuards: SystemD1WorkflowAdapter["withGuards"]
} = SystemD1WorkflowAdapter
