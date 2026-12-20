import { sql } from "drizzle-orm"
import { inquiryLinkRevisions as links } from "@open-base/core/database/schema/support/inquiry/inquiries"
import {
  storedInquiryLinkSchema,
  type StoredInquiryLink,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import type { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: links, target: "inquiry_link" }
const parse = (row: { snapshot_json: string }): StoredInquiryLink =>
  storedInquiryLinkSchema.parse(JSON.parse(row.snapshot_json))

export type InquiryLinkQuery = Omit<CatalogQuery, "search">

export class InquiryLinkRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 問い合わせの結び付けの版を一覧する。読んだ識別子と版を監査に残す。 */
  list(inquiryId: string, query: InquiryLinkQuery) {
    return readCatalogRevisions<StoredInquiryLink>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.inquiry_id') = ${inquiryId}`,
      },
      { ...query, search: undefined },
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, links, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 問い合わせに、別の確定した結び付けがあるか。一つの問い合わせで確定できる結び付けは一つ。 */
  async hasOtherConfirmed(inquiryId: string, id: string) {
    const [result] = await this.c.db.batch([
      toD1Statement(
        this.c.db,
        sql`SELECT 1 FROM ${links} current
          WHERE json_extract(current.snapshot_json, '$.inquiry_id') = ${inquiryId}
            AND current.record_id <> ${id}
            AND json_extract(current.snapshot_json, '$.status') = 'confirmed'
            AND current.revision = (SELECT max(v.revision) FROM ${links} v WHERE v.record_id = current.record_id)
          LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    return (result?.results.length ?? 0) > 0
  }

  save(link: InquiryLinkEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: link.snapshot, key, references })
  }
}
