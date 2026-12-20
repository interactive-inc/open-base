import { sql } from "drizzle-orm"
import { inquiryEntries as entries } from "@open-base/core/database/schema/support/inquiry/inquiries"
import {
  storedInquiryEntrySchema,
  type StoredInquiryEntry,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import type { InquiryEntryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-entry.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: entries, target: "inquiry_entry" }
const parse = (row: { snapshot_json: string }): StoredInquiryEntry =>
  storedInquiryEntrySchema.parse(JSON.parse(row.snapshot_json))

export type InquiryEntryQuery = Omit<CatalogQuery, "search" | "history" | "id">

export class InquiryEntryRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 問い合わせの経過を一覧する。訂正された記録も残して返し、訂正は `corrects_id` で元の記録を指す。本文で検索しない。
   * 読んだ記録の識別子だけを監査に残す。
   */
  list(inquiryId: string, query: InquiryEntryQuery) {
    return readCatalogRevisions<StoredInquiryEntry>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.inquiry_id') = ${inquiryId}`,
      },
      { ...query, history: false },
    )
  }

  /** 同じ冪等キーで記録した経過。経過は版を足さないので、同じ識別子の記録は `existing` に返す。 */
  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, entries, {
      id,
      key,
      compare: "first",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  /** 訂正する記録と、その記録をすでに訂正した記録があるかを一度に読む。 */
  async readCorrected(id: string) {
    const [target, corrections] = await this.c.db.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT snapshot_json FROM ${entries} WHERE record_id = ${id} LIMIT 1`,
      ),
      toD1Statement(
        this.c.db,
        sql`SELECT snapshot_json FROM ${entries}
          WHERE json_extract(snapshot_json, '$.corrects_id') = ${id} LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const row = target?.results[0]
    return {
      corrected: row ? parse(row) : undefined,
      alreadyCorrected: (corrections?.results.length ?? 0) > 0,
    }
  }

  save(entry: InquiryEntryEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entry.snapshot, key, references })
  }
}
