import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemAuditEventEntity } from "@open-base/core/system/audit/domain/entities/system-audit-event.entity"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/domain/definitions/audit-event.definition"
import { PrepareSystemAuditAppendInvariantAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/prepare-system-audit-append-invariant.adapter"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import {
  DENIED_AUDIT_WINDOW_MILLISECONDS,
  DENIED_AUDIT_LIMIT_PER_WINDOW,
} from "@open-base/core/system/audit/domain/definitions/audit/denied-audit-limit.definition"

type Context = SystemD1Context

/** 上位コンテキストを持たないSystem監査イベントのappend専用repository。 */
export class SystemAuditEventRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepareAppend(input: SystemAuditEventProps): readonly [D1PreparedStatement, D1PreparedStatement] {
    const record = SystemAuditEventEntity.restore(input)
    if (record instanceof Error) throw record
    const database = this.c.env.DB
    const insert = toD1Statement(
      database,
      sql`INSERT INTO system_audit_events
           (event_id, actor_account_id, action, target_type, target_id, outcome, reason_code,
            authorization_json, before_json, after_json, metadata_json, occurred_at)
         VALUES (${record.eventId}, ${record.actorAccountId}, ${record.action}, ${record.targetType}, ${record.targetId}, ${record.outcome}, ${record.reasonCode}, ${record.authorizationJson}, ${record.beforeJson}, ${record.afterJson}, ${record.metadataJson}, ${record.occurredAtEpochMilliseconds})`,
    )

    return Object.freeze([
      insert,
      new PrepareSystemAuditAppendInvariantAdapter(database).prepareSystemAuditAppendInvariant(
        record,
      ),
    ])
  }

  async append(
    record: SystemAuditEventProps,
    assertions: ReadonlyArray<D1PreparedStatement> = [],
    completionAssertions: ReadonlyArray<D1PreparedStatement> = [],
  ): Promise<void | Error> {
    try {
      const statements = this.prepareAppend(record)
      const results = await this.c.env.DB.batch([
        ...assertions,
        ...statements,
        ...completionAssertions,
      ])

      return results.length === assertions.length + 2 + completionAssertions.length &&
        results.every((result) => result.success)
        ? undefined
        : new Error("audit append did not succeed")
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("audit append failed")
    }
  }

  /** 反復可能な拒否だけを原子的に制限し、正常な省略と保存障害を区別する。 */
  async writeDenied(input: SystemAuditEventProps): Promise<"appended" | "limited" | Error> {
    const record = SystemAuditEventEntity.restore(input)
    if (record instanceof Error) return record
    if (
      record.outcome !== "denied" ||
      record.actorAccountId === null ||
      record.targetType === "auth"
    )
      return new Error("limited audit append requires an account-scoped access denial")
    try {
      const database = this.c.env.DB
      const insert = toD1Statement(
        database,
        sql`INSERT INTO system_audit_events
        (event_id, actor_account_id, action, target_type, target_id, outcome, reason_code,
         authorization_json, before_json, after_json, metadata_json, occurred_at)
        SELECT ${record.eventId}, ${record.actorAccountId}, ${record.action}, ${record.targetType}, ${record.targetId}, ${record.outcome}, ${record.reasonCode}, ${record.authorizationJson}, ${record.beforeJson}, ${record.afterJson}, ${record.metadataJson}, ${record.occurredAtEpochMilliseconds}
        WHERE (
          SELECT count(*) FROM system_audit_events
          WHERE actor_account_id = ${record.actorAccountId} AND outcome = 'denied' AND target_type <> 'auth'
            AND occurred_at >= ${record.occurredAtEpochMilliseconds - DENIED_AUDIT_WINDOW_MILLISECONDS}
        ) < ${DENIED_AUDIT_LIMIT_PER_WINDOW}`,
      )
      const results = await database.batch([
        insert,
        new PrepareSystemAuditAppendInvariantAdapter(database).prepareSystemAuditAppendInvariant(
          record,
          true,
        ),
      ])
      if (results.length !== 2 || results.some((result) => !result.success))
        return new Error("audit append did not succeed")
      const changes = results[0]?.meta.changes
      return changes === 1
        ? "appended"
        : changes === 0
          ? "limited"
          : new Error("unexpected audit append count")
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("audit append failed")
    }
  }
}
