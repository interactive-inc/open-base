import {
  InquiryLinkValue,
  type StoredInquiryLink,
} from "@open-base/core/support/inquiry/domain/values/inquiry-link.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { inquiryLinkRevisions as links } from "@open-base/core/database/schema/support/inquiry/inquiries"
import type { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: links, target: "inquiry_link" }
const parse = (row: { snapshot_json: string }): StoredInquiryLink =>
  InquiryLinkValue.storedInquiryLinkSchema.parse(JSON.parse(row.snapshot_json))

export type InquiryLinkQuery = Omit<CatalogQuery, "search">

export class InquiryLinkRepository {
  constructor(private readonly c: Context) {}

  /** 問い合わせの結び付けの版を一覧する。読んだ識別子と版を監査に残す。 */
  list(inquiryId: string, query: InquiryLinkQuery) {
    return this.c.var.revisions.read<StoredInquiryLink>(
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
    const replay = loaded.replay
    const current = loaded.current
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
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

  save(link: InquiryLinkEntity, key: string, references: readonly D1PreparedStatement[]) {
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
    return this.c.var.revisions.save(storage, { command, key, references })
  }
}
