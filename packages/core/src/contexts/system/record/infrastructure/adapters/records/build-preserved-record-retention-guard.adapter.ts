import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadAttachmentPreservation } from "@open-base/core/system/attachment/interface/queries/read-attachment-preservation"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>

/** 承認された本文の保持条件が未解除・有効であることを、照合確定時にも検査する。 */
export class BuildPreservedRecordRetentionGuardAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async build(options: OperationOptions, record: PreservedRecordEntity, at: Date) {
    if (options.assertions.length === 0) {
      return new Error("retention verification authorization required")
    }

    const preservation = await new ReadAttachmentPreservation(this.c).execute({
      preservationId: record.preservationId,
      assertions: options.assertions,
    })

    if (preservation instanceof Error) {
      return preservation
    }

    if (preservation === null || !record.matchesPreservation(preservation)) {
      return new Error("approved record preservation is not active")
    }

    const value = preservation

    if (value.retainUntil !== null && Date.parse(value.retainUntil) <= at.getTime()) {
      return new Error("approved record retention expired")
    }

    const retainUntil = value.retainUntil === null ? null : Date.parse(value.retainUntil)

    const guard = toD1Statement(
      this.c.env.DB,
      sql`WITH evaluation AS (
      SELECT max(${at.getTime()},CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AS at
    ) SELECT CASE WHEN EXISTS (
      SELECT 1 FROM system_attachment_preservations WHERE id=${value.id} AND attachment_id=${value.attachmentId}
        AND plaintext_sha256=${value.sha256} AND created_audit_event_id=${value.auditEventId} AND created_by_account_id=${value.actorAccountId} AND created_at=${Date.parse(value.createdAt)}
        AND kind=${value.kind} AND retain_until IS ${retainUntil} AND revision=1 AND released_at IS NULL
        AND created_at <= (SELECT at FROM evaluation)
        AND (kind='hold' OR retain_until > (SELECT at FROM evaluation))
    ) THEN 1 ELSE json_extract('{}','record_retention_changed') END`,
    )

    try {
      const statements = [...options.assertions, guard]
      const checked = await this.c.env.DB.batch(statements)

      if (checked.length !== statements.length || checked.some((result) => !result.success)) {
        return new Error("approved record retention unavailable")
      }

      return Object.freeze({ preservation: value, assertions: Object.freeze(statements) })
    } catch (cause) {
      return new Error("approved record retention unavailable", { cause })
    }
  }
}
