import { ForbiddenError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { HistoryExceptionEntity } from "@open-base/core/app/collection/domain/entities/history-exception.entity"
import type { AppActor } from "@open-base/core/app/collection/domain/values/app-change.value"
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
export type ExceptionAccess = {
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
  constructor(private readonly c: Context) {}
  async eligible(item: HistoryExceptionEntity) {
    const db = this.c.env.DB
    const org = item.actor.organizationId
    const account = item.actor.accountId
    const id = item.exceptionId
    const appId = item.appId

    const eligible = await toD1Statement(
      db,
      sql`SELECT 1 FROM ${collectionHistoryExceptions} x WHERE id=${id} AND organization_id=${org} AND app_id=${appId} AND recipient=${account} AND expires_at>${clock} AND NOT EXISTS(SELECT 1 FROM ${collectionExceptionActions} WHERE exception_id=x.id)`,
    ).first()

    return !!eligible
  }
  async save(access: ExceptionAccess, exception: HistoryExceptionEntity) {
    if (!(exception instanceof HistoryExceptionEntity) || access.actor !== exception.actor) {
      return new ForbiddenError("", "forbidden")
    }

    const actor = exception.actor
    const now = exception.now
    const metadata = exception.metadata
    const db = this.c.env.DB
    const guards = access.guards
    const org = actor.organizationId
    const account = actor.accountId
    const id = exception.exceptionId
    const appId = exception.appId
    const action = exception.action
    const reason = exception.reason
    const statements: D1PreparedStatement[] = []

    if (exception.action === "issue") {
      const recipient = exception.recipient
      const expiresAt = exception.expiresAt
      const incident = exception.incident
      const recordId = exception.recordId
      const collectionId = exception.collectionId
      const recordSequence = exception.recordSequence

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

    if (action === "read") {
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
    }

    const audit = access.auditRead(appId, "exception." + action, metadata)

    if (!audit.length) {
      return new ForbiddenError("", "forbidden")
    }

    try {
      const result = await db.batch<{ sequence: number; recorded_at: number; snapshot: string }>([
        ...guards,
        ...statements,
        ...audit,
      ])

      if (action !== "read") {
        return { exceptionId: id, action }
      }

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
      ) {
        return new ForbiddenError("", "forbidden", { cause: error })
      }

      throw error
    }
  }
}
