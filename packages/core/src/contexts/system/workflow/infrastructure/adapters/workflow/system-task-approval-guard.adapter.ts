import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemTaskApprovalTarget } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"

type OperationOptions = Readonly<{ approvalTask?: SystemTaskApprovalTarget }>

/** 保存した票の集計で承認された段階だけ、同じ一括書き込みで検査する。 */
export class SystemTaskApprovalGuardAdapter {
  constructor(private readonly c: Context) {}

  withAuthorization(options: OperationOptions) {
    return Object.freeze({ prepare: this.prepare.bind(this, options) })
  }

  prepare(options: OperationOptions, query: SQL): D1PreparedStatement {
    const target = options.approvalTask

    if (target === undefined) {
      return toD1Statement(this.c.env.DB, query)
    }

    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
      SELECT 1 FROM system_decision_tasks
      WHERE case_id=${target.caseId} AND task_key=${target.taskKey} AND round=${target.round}
        AND outcome='approved'
    ) THEN (${query}) ELSE 1 END`,
    )
  }
}
