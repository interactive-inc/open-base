import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/domain/definitions/audit-event.definition"
import {
  DENIED_AUDIT_WINDOW_MILLISECONDS,
  DENIED_AUDIT_LIMIT_PER_WINDOW,
} from "@open-base/core/system/audit/domain/definitions/audit/denied-audit-limit.definition"

type PrepareSystemAuditAppendInvariantAdapterContext = D1Database
type Context = PrepareSystemAuditAppendInvariantAdapterContext

/** 保存行の完全一致、または拒否専用の上限による省略をtransaction内で検証する。 */
export class PrepareSystemAuditAppendInvariantAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepareSystemAuditAppendInvariant(
    record: SystemAuditEventProps,
    allowLimitedDenial = false,
  ): D1PreparedStatement {
    const limitedDenial = allowLimitedDenial
      ? sql`OR (
         NOT EXISTS (SELECT 1 FROM system_audit_events WHERE event_id = ${record.eventId})
         AND (SELECT count(*) FROM system_audit_events
           WHERE actor_account_id = ${record.actorAccountId} AND outcome = 'denied' AND target_type <> 'auth'
             AND occurred_at >= ${record.occurredAtEpochMilliseconds - DENIED_AUDIT_WINDOW_MILLISECONDS}) >= ${DENIED_AUDIT_LIMIT_PER_WINDOW}
       )`
      : sql``
    return toD1Statement(
      this.c,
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
}
