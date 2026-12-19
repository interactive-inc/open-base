import { type AttachmentPreservationSnapshot } from "@open-base/core/system/attachment/domain/policies/restore-attachment-preservation-snapshot.policy"
import { openAttachmentPreservation } from "@open-base/core/system/attachment/interface/operations/open-attachment-preservation"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"

type Context = SystemD1Context & Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>
function snapshotSql(attachmentId: string) {
  return sql`SELECT json_group_array(json_array(id, attachment_id, plaintext_sha256,
  kind, retain_until, reason, created_by_account_id, created_at, created_audit_event_id, revision,
  release_operation_id, released_by_account_id, released_at, release_reason, release_audit_event_id)) AS snapshot
  FROM (SELECT * FROM system_attachment_preservations WHERE attachment_id = ${attachmentId} ORDER BY id)`
}

/** 同じ原文への全保全・解除を取得し、取得中の追加や解除を最終transactionで検知する。 */
export class PreparePreservedRecordRetentionHistoryAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(record: PreservedRecordEntity) {
    if (this.c.assertions.length === 0)
      return new Error("retention history authorization is required")
    try {
      const attachmentId = record.snapshot.attachmentId
      const batches = await this.c.env.DB.batch<{ snapshot: string }>([
        ...this.c.assertions,
        toD1Statement(this.c.env.DB, snapshotSql(attachmentId)),
      ])
      if (
        batches.length !== this.c.assertions.length + 1 ||
        batches.some((batch) => !batch.success)
      )
        return new Error("retention history snapshot unavailable")
      const snapshot = batches.at(-1)?.results.at(0)?.snapshot
      if (typeof snapshot !== "string") return new Error("retention history snapshot unavailable")
      const preservations: AttachmentPreservationSnapshot[] = []
      const reader = openAttachmentPreservation(this.c)
      while (true) {
        const page = await reader.findMany(
          attachmentId,
          preservations.at(-1)?.snapshot.id ?? "",
          100,
        )
        if (page instanceof Error) return page
        for (const preservation of page) {
          if (
            preservation.snapshot.attachmentId !== attachmentId ||
            preservation.snapshot.sha256 !== record.snapshot.attachmentDigest
          )
            return new Error("retention history belongs to different content")
          preservations.push(preservation)
        }
        if (page.length < 100) break
      }
      const original = preservations.find(
        (preservation) => preservation.snapshot.id === record.snapshot.preservationId,
      )
      if (
        original === undefined ||
        original.snapshot.createdAt !== record.snapshot.finalizedAt ||
        original.snapshot.actorAccountId !== record.snapshot.actorAccountId
      )
        return new Error("original retention history is missing")
      // 人の現在の保全参照資格を再検査し、開示監査と同じtransactionでguardを実行してから返す。
      return Object.freeze({
        preservations: Object.freeze(preservations.map((preservation) => preservation.snapshot)),
        guard: toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM (${snapshotSql(attachmentId)}) current WHERE current.snapshot = ${snapshot}
        ) THEN 1 ELSE json_extract('{}', 'record_retention_history_changed') END`,
        ),
      })
    } catch (cause) {
      return new Error("retention history unavailable", { cause })
    }
  }
}
