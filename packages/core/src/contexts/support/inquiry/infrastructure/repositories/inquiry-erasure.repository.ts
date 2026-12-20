import { and, eq, sql, type SQLWrapper } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  inquiryEntries as entries,
  inquiryErasures as erasures,
  inquiryHarassmentRevisions as harassment,
  inquiryLinkRevisions as links,
  inquiryRevisions as inquiries,
} from "@open-base/core/database/schema/support/inquiry/inquiries"
import type { InquiryErasureEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-erasure.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"

const erasureSchema = z.strictObject({
  inquiry_id: z.uuid(),
  basis: z.enum(["retention_expired", "individual_number"]),
  erased_at: z.string(),
  actor_account_id: z.string(),
  revision: z.number().int().positive(),
})
export type InquiryErasureRecord = z.infer<typeof erasureSchema>

const columns = {
  inquiry_id: erasures.inquiryId,
  basis: erasures.basis,
  erased_at: erasures.erasedAt,
  actor_account_id: erasures.actorAccountId,
  revision: erasures.revision,
}

/**
 * 問い合わせの内容の消去の保存先。消去の記録を先に入れ、同じバッチで版の件名、内容、台帳にいない相手の名前と住所、
 * 理由と、経過の本文、結び付けと事案の理由を null に置き換える。表のtriggerは消去の記録がある問い合わせの、この
 * 置き換えだけを許し、消した問い合わせに記録を足させない。
 */
export class InquiryErasureRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 同じ冪等キーの消去と、問い合わせの消去の記録を一度に読む。 */
  async load(inquiryId: string, key: string) {
    const [replay, erased] = await this.c.db.batch([
      toD1Statement(
        this.c.db,
        new QueryBuilder()
          .select(columns)
          .from(erasures)
          .where(
            and(eq(erasures.actorAccountId, this.c.accountId), eq(erasures.idempotencyKey, key)),
          ),
      ),
      toD1Statement(
        this.c.db,
        new QueryBuilder().select(columns).from(erasures).where(eq(erasures.inquiryId, inquiryId)),
      ),
      ...this.c.guards,
    ])
    const first = (value: typeof replay) => {
      const row = value?.results[0]
      return row ? erasureSchema.parse(row) : null
    }
    return { replay: first(replay), erased: first(erased) }
  }

  async save(erasure: InquiryErasureEntity, key: string) {
    const { db, guards, accountId, requestId, now } = this.c
    const inquiryId = erasure.command.inquiry_id
    const erasedAt = now.toISOString()
    const unchanged = batchGuard(
      db,
      sql`(SELECT max(${inquiries.revision}) FROM ${inquiries} WHERE ${inquiries.recordId} = ${inquiryId}) = ${erasure.target.revision}`,
    )
    const insert = toD1Statement(
      db,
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
      )}) VALUES (${inquiryId}, ${accountId}, ${requestId}, ${key}, ${erasedAt}, ${erasure.command.basis}, ${erasure.target.revision})`,
    )
    const ofInquiry = (snapshot: SQLWrapper) =>
      sql`json_extract(${snapshot}, '$.inquiry_id') = ${inquiryId}`
    const statements = [
      toD1Statement(
        db,
        sql`UPDATE ${inquiries} SET snapshot_json = json_replace(snapshot_json,
          '$.subject', NULL, '$.body', NULL, '$.reason', NULL,
          '$.requester.name', NULL, '$.requester.address', NULL)
          WHERE ${inquiries.recordId} = ${inquiryId}`,
      ),
      toD1Statement(
        db,
        sql`UPDATE ${entries} SET snapshot_json = json_replace(snapshot_json, '$.body', NULL)
          WHERE ${ofInquiry(entries.snapshotJson)}`,
      ),
      toD1Statement(
        db,
        sql`UPDATE ${links} SET snapshot_json = json_replace(snapshot_json, '$.reason', NULL)
          WHERE ${ofInquiry(links.snapshotJson)}`,
      ),
      toD1Statement(
        db,
        sql`UPDATE ${harassment} SET snapshot_json = json_replace(snapshot_json, '$.reason', NULL)
          WHERE ${ofInquiry(harassment.snapshotJson)}`,
      ),
    ]
    try {
      await db.batch([
        ...guards,
        unchanged,
        insert,
        ...statements,
        ...this.c.audit("inquiry_erasure", inquiryId, erasure.target.revision),
      ])
      return {
        inquiry_id: inquiryId,
        basis: erasure.command.basis,
        erased_at: erasedAt,
        actor_account_id: accountId,
        revision: erasure.target.revision,
      } satisfies InquiryErasureRecord
    } catch (error) {
      const { replay, erased } = await this.load(inquiryId, key)
      if (replay)
        return replay.inquiry_id === inquiryId && replay.basis === erasure.command.basis
          ? replay
          : ("idempotency_key_reused" as const)
      if (erased) return "inquiry_erased" as const
      if (error instanceof Error && /malformed JSON|constraint/i.test(error.message))
        return "inquiry_erasure_conflict" as const
      throw error
    }
  }
}
