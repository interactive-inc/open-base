import { sql } from "drizzle-orm"
import { privacyRequestVerifications as verifications } from "@open-base/core/database/schema/compliance/privacy/privacy"
import {
  privacyVerificationCommandSchema,
  type PrivacyVerificationCommand,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import type { PrivacyVerificationEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-verification.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: verifications, target: "privacy_verification" }
const parse = (row: { snapshot_json: string }) =>
  privacyVerificationCommandSchema.parse(JSON.parse(row.snapshot_json))

export type PrivacyRecordPage = Omit<CatalogQuery, "search" | "history" | "id">

export class PrivacyVerificationRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 請求の本人確認を一覧する。読んだ識別子だけを監査に残す。 */
  list(requestId: string, page: PrivacyRecordPage) {
    return readCatalogRevisions<PrivacyVerificationCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.request_id') = ${requestId}`,
      },
      { ...page, history: false },
    )
  }

  /** 同じ冪等キーで記録した確認と、同じ識別子の確認を一度に読む。 */
  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, verifications, {
      id,
      key,
      compare: "first",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  save(
    verification: PrivacyVerificationEntity,
    key: string,
    references: readonly D1PreparedStatement[],
  ) {
    return saveCatalogRevision(this.c, storage, { command: verification.snapshot, key, references })
  }
}
