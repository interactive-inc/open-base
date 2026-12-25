import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql, type SQLWrapper } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  inquiryEntries as entries,
  inquiryErasures as erasures,
  inquiryHarassmentRevisions as harassment,
  inquiryLinkRevisions as links,
  inquiryRevisions as inquiries,
} from "@open-base/core/database/schema/support/inquiry"
import type { InquiryErasureEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-erasure.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"

const erasureSchema = z.strictObject({
  inquiry_id: z.uuid(),
  basis: z.enum(["retention_expired", "individual_number"]),
  erased_at: z.string(),
  actor_account_id: z.string(),
  revision: z.number().int().positive(),
})
type InquiryErasureRecord = z.infer<typeof erasureSchema>

const columns = {
  inquiry_id: erasures.inquiryId,
  basis: erasures.basis,
  erased_at: erasures.erasedAt,
  actor_account_id: erasures.actorAccountId,
  revision: erasures.revision,
}

/**
 * 問い合わせの内容の消去の保存先。消去の記録を先に入れ、同じバッチで版の件名、内容、理由、台帳にいない相手の法人番号の
 * ほかの項目と、経過の本文、結び付けと事案の理由を null に置き換える。表のtriggerは消去の記録がある問い合わせの、この
 * 置き換えだけを許し、消した問い合わせに記録を足させない。
 */
export class InquiryErasureRepository {
  constructor(private readonly c: Context) {}

  /** 同じ冪等キーの消去と、問い合わせの消去の記録を一度に読む。 */
  async load(inquiryId: string, key: string) {
    const batch2 = await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select(columns)
          .from(erasures)
          .where(
            and(
              eq(erasures.actorAccountId, this.c.var.revisions.access.accountId),
              eq(erasures.idempotencyKey, key),
            ),
          ),
      ),
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder().select(columns).from(erasures).where(eq(erasures.inquiryId, inquiryId)),
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const replay = batch2[0]
    const erased = batch2[1]

    const first = (value: typeof replay) => {
      const row = value?.results[0]

      return row ? erasureSchema.parse(row) : null
    }

    return { replay: first(replay), erased: first(erased) }
  }

  async save(erasure: InquiryErasureEntity, key: string) {
    const erasedAt = this.c.var.revisions.access.now.toISOString()

    const unchanged = batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${inquiries.revision}) FROM ${inquiries} WHERE ${inquiries.recordId} = ${erasure.inquiryId}) = ${erasure.target.revision}`,
    )

    const insert = toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${erasures} (${sql.join(
        [
          erasures.inquiryId,
          erasures.actorAccountId,
          erasures.requestId,
          erasures.idempotencyKey,
          erasures.erasedAt,
          erasures.basis,
          erasures.revision,
        ].map((column) => sql.identifier(column.name)),
        sql`, `,
      )}) VALUES (${erasure.inquiryId}, ${this.c.var.revisions.access.accountId}, ${this.c.var.revisions.access.requestId}, ${key}, ${erasedAt}, ${erasure.basis}, ${erasure.target.revision})`,
    )

    const ofInquiry = (snapshot: SQLWrapper) =>
      sql`json_extract(${snapshot}, '$.inquiry_id') = ${erasure.inquiryId}`

    const statements = [
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE ${inquiries} SET snapshot_json = json_replace(snapshot_json,
          '$.subject', NULL, '$.body', NULL, '$.reason', NULL,
          '$.requester.name', NULL, '$.requester.organization_name', NULL, '$.requester.title', NULL,
          '$.requester.email', NULL, '$.requester.phone', NULL, '$.requester.address', NULL)
          WHERE ${inquiries.recordId} = ${erasure.inquiryId}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE ${entries} SET snapshot_json = json_replace(snapshot_json, '$.body', NULL)
          WHERE ${ofInquiry(entries.snapshotJson)}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE ${links} SET snapshot_json = json_replace(snapshot_json, '$.reason', NULL)
          WHERE ${ofInquiry(links.snapshotJson)}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE ${harassment} SET snapshot_json = json_replace(snapshot_json, '$.reason', NULL)
          WHERE ${ofInquiry(harassment.snapshotJson)}`,
      ),
    ]

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        unchanged,
        insert,
        ...statements,
        ...this.c.var.revisions.access.audit({
          targetType: "inquiry_erasure",
          targetId: erasure.inquiryId,
          revision: erasure.target.revision,
          action: "inquiry_erasure.record.saved",
        }),
      ])

      return {
        inquiry_id: erasure.inquiryId,
        basis: erasure.basis,
        erased_at: erasedAt,
        actor_account_id: this.c.var.revisions.access.accountId,
        revision: erasure.target.revision,
      } satisfies InquiryErasureRecord
    } catch (error) {
      const loaded = await this.load(erasure.inquiryId, key)

      if (loaded.replay) {
        return loaded.replay.inquiry_id === erasure.inquiryId &&
          loaded.replay.basis === erasure.basis
          ? loaded.replay
          : new ConflictError("idempotency_key_reused")
      }

      if (loaded.erased) {
        return new ConflictError("inquiry_erased")
      }

      if (error instanceof Error && /malformed JSON|constraint/i.test(error.message)) {
        return new ConflictError("inquiry_erasure_conflict", undefined, { cause: error })
      }

      throw error
    }
  }
}
