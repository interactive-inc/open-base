import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  inquiryEntries as entries,
  inquiryRevisions as inquiries,
} from "@open-base/core/database/schema/support/inquiry"
import { InquiryEntryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-entry.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const id = z.uuid().lowercase()
const channel = z.enum(["email", "phone", "form", "chat", "in_person", "other"])

/** 保存した対応の経過。消去した問い合わせでは本文が null になる。 */
const recordSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  inquiry_id: id,
  kind: z.enum(["response", "note"]),
  channel: channel.nullable(),
  corrects_id: id.nullable(),
  body: z.string().nullable(),
})

type InquiryEntryRecord = z.infer<typeof recordSchema>

const storage = { table: entries, target: "inquiry_entry" }

type InquiryEntryQuery = Omit<CatalogQuery, "search" | "history" | "id">

export class InquiryEntryRepository {
  constructor(private readonly c: Context) {}

  /**
   * 問い合わせの経過を、記録した順に一覧する。訂正された記録も残して返し、訂正は `corrects_id` で元の記録を指す。本文で
   * 検索しない。読んだ記録の識別子だけを監査に残す。
   */
  list(inquiryId: string, query: InquiryEntryQuery) {
    return this.c.var.revisions.read<InquiryEntryRecord>(
      {
        ...storage,
        order: sql`current.recorded_at`,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.inquiry_id') = ${inquiryId}`,
      },
      { ...query, history: false },
    )
  }

  /** 同じ冪等キーで記録した経過。経過は版を足さないので、同じ識別子の記録は `existing` に返す。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(entries, {
      id,
      key,
      compare: "first",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      existing: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 訂正する記録と、その記録をすでに訂正した記録があるかを一度に読む。 */
  async readCorrected(id: string) {
    const batch2 = await this.c.env.DB.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${entries} WHERE record_id = ${id} LIMIT 1`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${entries}
          WHERE json_extract(snapshot_json, '$.corrects_id') = ${id} LIMIT 1`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const target = batch2[0]
    const corrections = batch2[1]
    const row = target?.results[0]

    return {
      corrected: row ? this.restore(row) : undefined,
      alreadyCorrected: (corrections?.results.length ?? 0) > 0,
    }
  }

  /**
   * 経過を一件足す。`inquiryRevision` は読んだ問い合わせの最新の版。同時に終了した問い合わせへ追記しないように、版が
   * 進んでいれば同じバッチで取り消す。
   */
  save(entry: InquiryEntryEntity, key: string, inquiryRevision: number) {
    const command = {
      id: entry.id,
      expected_revision: 0 as const,
      inquiry_id: entry.inquiryId,
      kind: entry.kind,
      channel: entry.channel,
      corrects_id: entry.correctsId,
      body: entry.body,
    }

    const unchanged = batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${inquiries.revision}) FROM ${inquiries} WHERE ${inquiries.recordId} = ${entry.inquiryId}) = ${inquiryRevision}`,
    )

    return this.c.var.revisions.save(storage, { command, key, references: [unchanged] })
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = recordSchema.parse(JSON.parse(stored.snapshot_json))

    return new InquiryEntryEntity({
      id: row.id,
      inquiryId: row.inquiry_id,
      kind: row.kind,
      channel: row.channel,
      correctsId: row.corrects_id,
      body: row.body,
    })
  }
}
