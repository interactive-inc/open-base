import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { inquiryLinkRevisions as links } from "@open-base/core/database/schema/support/inquiry"
import { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。消去した問い合わせでは理由が null になる。 */
const recordSchema = z.strictObject({
  id,
  expected_revision: revision,
  inquiry_id: id,
  target: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("person"), person_id: id }),
    z.strictObject({ type: z.literal("organization"), organization_id: id }),
  ]),
  basis: z.enum(["human_confirmed", "corporate_number_match"]),
  evidence: z.enum(["reply", "call", "document", "meeting", "corporate_number", "other"]),
  status: z.enum(["proposed", "confirmed", "rejected", "withdrawn"]),
  reason: z.string().nullable(),
})

type InquiryLinkRecord = z.infer<typeof recordSchema>

const storage = { table: links, target: "inquiry_link" }

type InquiryLinkQuery = Omit<CatalogQuery, "search">

export class InquiryLinkRepository {
  constructor(private readonly c: Context) {}

  /** 問い合わせの結び付けの版を一覧する。読んだ識別子と版を監査に残す。 */
  list(inquiryId: string, query: InquiryLinkQuery) {
    return this.c.var.revisions.read<InquiryLinkRecord>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.inquiry_id') = ${inquiryId}`,
      },
      { ...query, search: undefined },
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(links, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 問い合わせに、別の確定した結び付けがあるか。一つの問い合わせで確定できる結び付けは一つ。 */
  async hasOtherConfirmed(inquiryId: string, id: string) {
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT 1 FROM ${links} current
          WHERE json_extract(current.snapshot_json, '$.inquiry_id') = ${inquiryId}
            AND current.record_id <> ${id}
            AND json_extract(current.snapshot_json, '$.status') = 'confirmed'
            AND current.revision = (SELECT max(v.revision) FROM ${links} v WHERE v.record_id = current.record_id)
          LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  save(link: InquiryLinkEntity, key: string) {
    const command = {
      id: link.id,
      expected_revision: link.baseRevision,
      inquiry_id: link.inquiryId,
      target: link.target,
      basis: link.basis,
      evidence: link.evidence,
      status: link.status,
      reason: link.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = recordSchema.parse(JSON.parse(stored.snapshot_json))

    return new InquiryLinkEntity({
      id: row.id,
      baseRevision: row.expected_revision,
      inquiryId: row.inquiry_id,
      target: row.target,
      basis: row.basis,
      evidence: row.evidence,
      status: row.status,
      reason: row.reason,
    })
  }
}
