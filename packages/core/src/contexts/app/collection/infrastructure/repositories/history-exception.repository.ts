import { HistoryExceptionEntity } from "@open-base/core/app/collection/domain/entities/history-exception.entity"
import type { AppActor } from "@open-base/core/app/collection/domain/definitions/command.definition"
import {
  collectionEvents,
  collectionExceptionActions,
  collectionHistoryExceptions,
  collectionMigrationRows,
  collectionRecords,
} from "@open-base/core/database/schema/app/collection/collections"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

const clock = sql`CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)`
type Access = {
  database: D1Database
  actor: AppActor
  now: number
  guards: readonly D1PreparedStatement[]
  requireIntent: (metadata: Record<string, unknown>) => Promise<void>
  auditRead: (
    appId: string,
    action: string,
    metadata: Record<string, unknown>,
  ) => readonly D1PreparedStatement[]
}
export class HistoryExceptionRepository {
  constructor(private readonly access: Access) {}
  async eligible({ actor, command }: HistoryExceptionEntity) {
    const { database: db } = this.access
    const { organizationId: org, accountId: account } = actor
    const { exceptionId: id, appId } = command
    const eligible = await toD1Statement(
      db,
      sql`SELECT 1 FROM ${collectionHistoryExceptions} x WHERE id=${id} AND organization_id=${org} AND app_id=${appId} AND recipient=${account} AND expires_at>${clock} AND NOT EXISTS(SELECT 1 FROM ${collectionExceptionActions} WHERE exception_id=x.id)`,
    ).first()
    return !!eligible
  }
  async save(exception: HistoryExceptionEntity) {
    if (!(exception instanceof HistoryExceptionEntity) || this.access.actor !== exception.actor)
      return "forbidden" as const
    const { command, actor, now, metadata } = exception
    const { database: db, guards } = this.access
    const { organizationId: org, accountId: account } = actor
    const { exceptionId: id, appId, action, reason } = command
    const statements: D1PreparedStatement[] = []
    if (command.action === "issue") {
      const { recipient, expiresAt, incident, recordId, collectionId, recordSequence } = command
      statements.push(
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionHistoryExceptions}
 SELECT ${id},organization_id,app_id,collection_id,record_id,sequence,${account},${recipient},${incident},${reason},${now},${expiresAt}
 FROM ${collectionRecords} WHERE organization_id=${org} AND app_id=${appId} AND collection_id=${collectionId} AND record_id=${recordId} AND sequence=${recordSequence} AND ${expiresAt}>${clock}
 AND EXISTS(SELECT 1 FROM system_accounts WHERE id=${recipient} AND status='active' AND closed_at IS NULL)`,
        ),
      )
    } else {
      const condition =
        action === "read"
          ? sql`recipient=${account} AND issued_at<=${clock} AND expires_at>${clock}
 AND NOT EXISTS(SELECT 1 FROM ${collectionExceptionActions} WHERE exception_id=x.id)
 AND EXISTS(SELECT 1 FROM ${collectionRecords} r WHERE r.organization_id=x.organization_id AND r.app_id=x.app_id AND r.collection_id=x.collection_id AND r.record_id=x.record_id AND r.sequence=x.record_sequence)`
          : action === "review"
            ? sql`recipient<>${account} AND (expires_at<=${clock} OR EXISTS(SELECT 1 FROM ${collectionExceptionActions} WHERE exception_id=x.id AND action IN ('read','revoke')))`
            : sql`recipient<>${account} AND NOT EXISTS(SELECT 1 FROM ${collectionExceptionActions} WHERE exception_id=x.id AND action IN ('read','review'))`
      statements.push(
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionExceptionActions} SELECT id,${action},${account},${reason},${clock} FROM ${collectionHistoryExceptions} x WHERE id=${id} AND organization_id=${org} AND app_id=${appId} AND ${condition}`,
        ),
      )
    }
    statements.push(
      toD1Statement(
        db,
        sql`SELECT CASE WHEN changes()=1 THEN 1 ELSE json_extract('{}','exception_denied') END`,
      ),
    )
    if (action === "read")
      statements.push(
        toD1Statement(
          db,
          sql`SELECT e.sequence,e.recorded_at,coalesce(m.snapshot_json,e.snapshot_json) AS snapshot
FROM ${collectionHistoryExceptions} x JOIN ${collectionEvents} e ON e.organization_id=x.organization_id AND e.app_id=x.app_id
LEFT JOIN ${collectionMigrationRows} m ON m.organization_id=e.organization_id AND m.app_id=e.app_id AND m.sequence=e.sequence AND m.collection_id=x.collection_id AND m.record_id=x.record_id
WHERE x.id=${id} AND e.sequence<=x.record_sequence AND (m.sequence IS NOT NULL OR (json_extract(e.snapshot_json,'$.row.collectionId')=x.collection_id AND json_extract(e.snapshot_json,'$.row.recordId')=x.record_id))
ORDER BY e.sequence DESC LIMIT 21`,
        ),
      )
    const audit = this.access.auditRead(appId, "exception." + action, metadata)
    if (!audit.length) return "forbidden" as const
    try {
      const result = await db.batch<{ sequence: number; recorded_at: number; snapshot: string }>([
        ...guards,
        ...statements,
        ...audit,
      ])
      if (action !== "read") return { exceptionId: id, action }
      const rows = result[guards.length + 2]!.results
      return {
        exceptionId: id,
        history: rows.slice(0, 20).map((row) => ({
          sequence: row.sequence,
          recordedAt: row.recorded_at,
          row: JSON.parse(row.snapshot).row,
        })),
        truncated: rows.length > 20,
      }
    } catch (error) {
      if (
        error instanceof Error &&
        /exception_denied|UNIQUE constraint failed: collection_(exception_actions|history_exceptions)/.test(
          error.message,
        )
      )
        return "forbidden" as const
      throw error
    }
  }
}
