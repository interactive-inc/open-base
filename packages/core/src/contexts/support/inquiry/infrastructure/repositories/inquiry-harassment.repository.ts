import { sql } from "drizzle-orm"
import { inquiryHarassmentRevisions as harassment } from "@open-base/core/database/schema/support/inquiry/inquiries"
import {
  storedInquiryHarassmentSchema,
  type StoredInquiryHarassment,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import type { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: harassment, target: "inquiry_harassment" }
const parse = (row: { snapshot_json: string }) =>
  storedInquiryHarassmentSchema.parse(JSON.parse(row.snapshot_json))

export type InquiryHarassmentQuery = Omit<CatalogQuery, "search" | "id">

export class InquiryHarassmentRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 問い合わせのカスタマーハラスメントの事案の版を一覧する。読んだ識別子と版を監査に残す。 */
  list(inquiryId: string, query: InquiryHarassmentQuery) {
    return readCatalogRevisions<StoredInquiryHarassment>(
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
    const { replay, current } = await loadCatalogRevision(this.c, harassment, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 問い合わせに別の事案があるか。一つの問い合わせに事案は一つ。 */
  async hasOtherCase(inquiryId: string, id: string) {
    const [result] = await this.c.db.batch([
      toD1Statement(
        this.c.db,
        sql`SELECT 1 FROM ${harassment}
          WHERE json_extract(snapshot_json, '$.inquiry_id') = ${inquiryId} AND record_id <> ${id}
          LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    return (result?.results.length ?? 0) > 0
  }

  save(entity: InquiryHarassmentEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.snapshot, key, references })
  }
}
