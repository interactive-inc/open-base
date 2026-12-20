import { sql } from "drizzle-orm"
import { privacyNoticeRevisions as notices } from "@open-base/core/database/schema/compliance/privacy/privacy"
import {
  privacyNoticeCommandSchema,
  type PrivacyNoticeCommand,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import type { PrivacyNoticeEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-notice.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: notices, target: "privacy_notice" }
const parse = (row: { snapshot_json: string }) =>
  privacyNoticeCommandSchema.parse(JSON.parse(row.snapshot_json))

export class PrivacyNoticeRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 公表事項の版を一覧する。検索語は題名に一致させる。 */
  list(query: CatalogQuery) {
    return readCatalogRevisions<PrivacyNoticeCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.title')), lower(${search})) > 0`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, notices, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(notice: PrivacyNoticeEntity, key: string) {
    return saveCatalogRevision(this.c, storage, { command: notice.snapshot, key })
  }
}
