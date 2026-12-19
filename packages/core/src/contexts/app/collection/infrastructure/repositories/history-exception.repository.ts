import { HistoryExceptionEntity } from "@/contexts/app/collection/domain/entities/history-exception.entity"
import type { AppActor } from "@/contexts/app/collection/domain/definitions/command.definition"

const clock = "CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)"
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
    const eligible = await db
      .prepare(
        `SELECT 1 FROM collection_history_exceptions x WHERE id=? AND organization_id=? AND app_id=? AND recipient=? AND expires_at>${clock} AND NOT EXISTS(SELECT 1 FROM collection_exception_actions WHERE exception_id=x.id)`,
      )
      .bind(id, org, appId, account)
      .first()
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
        db
          .prepare(`INSERT INTO collection_history_exceptions
 SELECT ?,organization_id,app_id,collection_id,record_id,sequence,?,?,?,?,?,?
 FROM collection_records WHERE organization_id=? AND app_id=? AND collection_id=? AND record_id=? AND sequence=? AND ?>${clock}
 AND EXISTS(SELECT 1 FROM system_accounts WHERE id=? AND status='active' AND closed_at IS NULL)`)
          .bind(
            id,
            account,
            recipient,
            incident,
            reason,
            now,
            expiresAt,
            org,
            appId,
            collectionId,
            recordId,
            recordSequence,
            expiresAt,
            recipient,
          ),
      )
    } else {
      const condition =
        action === "read"
          ? `recipient=? AND issued_at<=${clock} AND expires_at>${clock}
 AND NOT EXISTS(SELECT 1 FROM collection_exception_actions WHERE exception_id=x.id)
 AND EXISTS(SELECT 1 FROM collection_records r WHERE r.organization_id=x.organization_id AND r.app_id=x.app_id AND r.collection_id=x.collection_id AND r.record_id=x.record_id AND r.sequence=x.record_sequence)`
          : action === "review"
            ? `recipient<>? AND (expires_at<=${clock} OR EXISTS(SELECT 1 FROM collection_exception_actions WHERE exception_id=x.id AND action IN ('read','revoke')))`
            : `recipient<>? AND NOT EXISTS(SELECT 1 FROM collection_exception_actions WHERE exception_id=x.id AND action IN ('read','review'))`
      statements.push(
        db
          .prepare(
            `INSERT INTO collection_exception_actions SELECT id,?,?,?,${clock} FROM collection_history_exceptions x WHERE id=? AND organization_id=? AND app_id=? AND ${condition}`,
          )
          .bind(action, account, reason, id, org, appId, account),
      )
    }
    statements.push(
      db.prepare(
        "SELECT CASE WHEN changes()=1 THEN 1 ELSE json_extract('{}','exception_denied') END",
      ),
    )
    if (action === "read")
      statements.push(
        db
          .prepare(`SELECT e.sequence,e.recorded_at,coalesce(m.snapshot_json,e.snapshot_json) AS snapshot
FROM collection_history_exceptions x JOIN collection_events e ON e.organization_id=x.organization_id AND e.app_id=x.app_id
LEFT JOIN collection_migration_rows m ON m.organization_id=e.organization_id AND m.app_id=e.app_id AND m.sequence=e.sequence AND m.collection_id=x.collection_id AND m.record_id=x.record_id
WHERE x.id=? AND e.sequence<=x.record_sequence AND (m.sequence IS NOT NULL OR (json_extract(e.snapshot_json,'$.row.collectionId')=x.collection_id AND json_extract(e.snapshot_json,'$.row.recordId')=x.record_id))
ORDER BY e.sequence DESC LIMIT 21`)
          .bind(id),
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
