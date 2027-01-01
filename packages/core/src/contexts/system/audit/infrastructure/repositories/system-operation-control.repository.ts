import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { systemOperationControls } from "@open-base/core/database/schema/system/audit/operation-controls"
import type { SystemOperationControlRecord } from "@open-base/core/system/audit/domain/values/operation-control.value"

const table = systemOperationControls
const columns = [
  table.id,
  table.requestId,
  table.phase,
  table.operation,
  table.feature,
  table.level,
  table.principalKind,
  table.actorAccountId,
  table.stepUp,
  table.approval,
  table.reasonCode,
  table.reasonPresence,
  table.authorityJson,
  table.status,
  table.targetJson,
  table.recordedAt,
]

/** 操作の統制の記録を追記する。更新と削除はtriggerが拒否する。 */
export class SystemOperationControlRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async append(record: SystemOperationControlRecord): Promise<Error | null> {
    try {
      const result = (
        await this.c.env.DB.batch([
          toD1Statement(
            this.c.env.DB,
            sql`INSERT INTO ${table} (${sql.join(
              columns.map((column) => sql.identifier(column.name)),
              sql`, `,
            )}) VALUES (${sql.join(
              [
                this.c.var.uuid(),
                record.requestId,
                record.phase,
                record.operation,
                record.feature,
                record.level,
                record.principalKind,
                record.actorAccountId,
                record.stepUp,
                record.approval,
                record.reasonCode,
                record.reasonPresence ?? null,
                record.authorityJson ?? null,
                record.status,
                JSON.stringify(record.target),
                record.recordedAt.getTime(),
              ].map((value) => sql`${value}`),
              sql`, `,
            )})`,
          ),
        ])
      )[0]

      return result?.success ? null : new Error("operation control was not recorded")
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("operation control was not recorded")
    }
  }
}
