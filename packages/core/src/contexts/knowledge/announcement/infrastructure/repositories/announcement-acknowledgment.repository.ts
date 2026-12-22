import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, asc, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import {
  announcementAcknowledgments,
  announcementRevisions,
} from "@open-base/core/database/schema/knowledge/announcement/announcements"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

export type AnnouncementAcknowledgment = Readonly<{
  announcement_id: string
  revision: number
  employee_id: string
  acknowledged_at: string
}>

type Row = Readonly<{
  announcement_id: string
  content_revision: number
  employee_id: string
  acknowledged_at: string
}>

const ack = announcementAcknowledgments
const columns = {
  announcement_id: ack.announcementId,
  content_revision: ack.contentRevision,
  employee_id: ack.employeeId,
  acknowledged_at: ack.acknowledgedAt,
}
const toAcknowledgment = (row: Row): AnnouncementAcknowledgment => ({
  announcement_id: row.announcement_id,
  revision: row.content_revision,
  employee_id: row.employee_id,
  acknowledged_at: row.acknowledged_at,
})

/** 確認の記録。追記だけで、同じ人が同じ本文の版を確認した記録は一つ。 */
export class AnnouncementAcknowledgmentRepository {
  constructor(private readonly c: Context) {}

  /** 同じ冪等キーで記録した確認と、同じ人が同じ版を確認した記録を一度に読む。 */
  async load(input: Readonly<{ id: string; revision: number; employeeId: string; key: string }>) {
    const batch2 = await this.c.env.DB.batch<Row>([
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select(columns)
          .from(ack)
          .where(
            and(
              eq(ack.actorAccountId, this.c.var.revisions.access.accountId),
              eq(ack.idempotencyKey, input.key),
            ),
          ),
      ),
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select(columns)
          .from(ack)
          .where(
            and(
              eq(ack.announcementId, input.id),
              eq(ack.contentRevision, input.revision),
              eq(ack.employeeId, input.employeeId),
            ),
          ),
      ),
      ...this.c.var.revisions.access.guards,
    ])
    const replay = batch2[0]
    const existing = batch2[1]
    const saved = replay?.results[0]
    const found = existing?.results[0]
    return {
      replay: saved ? toAcknowledgment(saved) : null,
      existing: found ? toAcknowledgment(found) : null,
    }
  }

  /** 告知のすべての確認。古い本文の版の確認も返す。 */
  async list(id: string) {
    const result = (
      await this.c.env.DB.batch<Row>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select(columns)
            .from(ack)
            .where(eq(ack.announcementId, id))
            .orderBy(asc(ack.employeeId), asc(ack.contentRevision)),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    if (!result) throw new Error("announcement_acknowledgments_unavailable")
    return result.results.map(toAcknowledgment)
  }

  /**
   * 確認を足す。読んだ後に告知が訂正、取り下げ、終了していれば、同じバッチの検査で取り消す。対象者と最新の
   * 本文の版はtriggerでも確かめる。
   */
  async save(
    input: Readonly<{ id: string; revision: number; employeeId: string; today: string }>,
    key: string,
  ): Promise<AnnouncementAcknowledgment | ConflictError> {
    const head = alias(announcementRevisions, "head")
    const latest = alias(announcementRevisions, "latest")
    const onDisplay = batchGuard(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${announcementRevisions} ${head}
        WHERE ${head.recordId} = ${input.id}
          AND ${head.revision} = (SELECT max(${latest.revision}) FROM ${announcementRevisions} ${latest} WHERE ${latest.recordId} = ${input.id})
          AND json_extract(${head.snapshotJson}, '$.status') = 'published'
          AND json_extract(${head.snapshotJson}, '$.content_revision') = ${input.revision}
          AND json_extract(${head.snapshotJson}, '$.published_on') <= ${input.today}
          AND json_extract(${head.snapshotJson}, '$.ends_on') >= ${input.today})`,
    )
    const acknowledgedAt = this.c.var.revisions.access.now.toISOString()
    const insert = toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${ack} (${sql.identifier(ack.announcementId.name)}, ${sql.identifier(ack.contentRevision.name)},
        ${sql.identifier(ack.employeeId.name)}, ${sql.identifier(ack.actorAccountId.name)}, ${sql.identifier(ack.requestId.name)},
        ${sql.identifier(ack.idempotencyKey.name)}, ${sql.identifier(ack.acknowledgedAt.name)})
        VALUES (${input.id}, ${input.revision}, ${input.employeeId}, ${this.c.var.revisions.access.accountId}, ${this.c.var.revisions.access.requestId}, ${key}, ${acknowledgedAt})`,
    )
    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        onDisplay,
        insert,
        ...this.c.var.revisions.access.audit(
          "announcement_acknowledgment",
          input.id,
          input.revision,
        ),
      ])
      return {
        announcement_id: input.id,
        revision: input.revision,
        employee_id: input.employeeId,
        acknowledged_at: acknowledgedAt,
      }
    } catch (error) {
      const loaded = await this.load({ ...input, key })
      const replay = loaded.replay
      const existing = loaded.existing
      if (replay)
        return replay.announcement_id === input.id &&
          replay.revision === input.revision &&
          replay.employee_id === input.employeeId
          ? replay
          : new ConflictError("idempotency_key_reused")
      if (existing) return existing
      if (
        error instanceof Error &&
        /malformed JSON|announcement_acknowledgment_rejected|constraint/i.test(error.message)
      )
        return new ConflictError("announcement_changed")
      throw error
    }
  }

  /** 告知を消すときに、その告知の確認の記録を全て消す文。告知の削除と同じバッチに並べる。 */
  prepareDelete(announcementId: string) {
    return toD1Statement(
      this.c.env.DB,
      sql`DELETE FROM ${ack} WHERE ${ack.announcementId} = ${announcementId}`,
    )
  }
}
