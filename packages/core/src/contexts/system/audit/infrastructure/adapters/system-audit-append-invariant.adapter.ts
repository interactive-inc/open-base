import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"

/** 保存行の完全一致、または拒否専用の上限による省略をtransaction内で検証する。 */
export class SystemAuditAppendInvariantAdapter {
  /** 認証以外の拒否記録を、アカウントごとに直近の時間窓で制限する。 */
  private static readonly deniedWindowMilliseconds = 15 * 60 * 1000

  private static readonly deniedLimitPerWindow = 20

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  build(record: SystemAuditEventValue, allowLimitedDenial = false): D1PreparedStatement {
    const limitedDenial = allowLimitedDenial
      ? sql`OR (
         NOT EXISTS (SELECT 1 FROM system_audit_events WHERE event_id = ${record.eventId})
         AND NOT (${this.withinDeniedLimit(record)})
       )`
      : sql``

    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
         SELECT 1
         FROM system_audit_events
         WHERE event_id = ${record.eventId}
           AND actor_account_id IS ${record.actorAccountId}
           AND action = ${record.action}
           AND target_type = ${record.targetType}
           AND target_id IS ${record.targetId}
           AND outcome = ${record.outcome}
           AND reason_code IS ${record.reasonCode}
           AND authorization_json IS ${record.authorizationJson}
           AND before_json IS ${record.beforeJson}
           AND after_json IS ${record.afterJson}
           AND metadata_json IS ${record.metadataJson}
           AND occurred_at = ${record.occurredAtEpochMilliseconds}
       ) ${limitedDenial} THEN 1 ELSE json_extract('', '$') END AS ok`,
    )
  }

  /** 直近の時間窓で、この主体の拒否をまだ記録できるときだけ真になる条件。 */
  withinDeniedLimit(record: SystemAuditEventValue): SQL {
    return sql`(SELECT count(*) FROM system_audit_events
      WHERE actor_account_id = ${record.actorAccountId} AND outcome = 'denied' AND target_type <> 'auth'
        AND occurred_at >= ${record.occurredAtEpochMilliseconds - SystemAuditAppendInvariantAdapter.deniedWindowMilliseconds}) < ${SystemAuditAppendInvariantAdapter.deniedLimitPerWindow}`
  }
}
