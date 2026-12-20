import { sql } from "drizzle-orm"
import { privacyRequestActions as actions } from "@open-base/core/database/schema/compliance/privacy/privacy"
import {
  storedPrivacyActionSchema,
  type StoredPrivacyAction,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import type { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import type { PrivacyRecordPage } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-verification.repository"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: actions, target: "privacy_action" }
const parse = (row: { snapshot_json: string }) =>
  storedPrivacyActionSchema.parse(JSON.parse(row.snapshot_json))

export class PrivacyActionRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 請求の対応を一覧する。参照と範囲だけを返し、記録の中身は持たない。読んだ識別子だけを監査に残す。 */
  list(requestId: string, page: PrivacyRecordPage) {
    return readCatalogRevisions<StoredPrivacyAction>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.request_id') = ${requestId}`,
      },
      { ...page, history: false },
    )
  }

  /** 同じ冪等キーで記録した対応と、同じ識別子の対応を一度に読む。 */
  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, actions, {
      id,
      key,
      compare: "first",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  save(action: PrivacyActionEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: action.snapshot, key, references })
  }
}
