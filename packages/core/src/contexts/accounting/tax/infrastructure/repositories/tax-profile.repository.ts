import { sql, type SQL } from "drizzle-orm"
import { taxProfileRevisions } from "@open-base/core/database/schema/accounting/tax/taxes"
import {
  taxProfileSnapshotSchema,
  type TaxProfileEntity,
  type TaxProfileSnapshot,
} from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: taxProfileRevisions, target: "tax_profile" }
const parse = (row: { snapshot_json: string }) =>
  taxProfileSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export class TaxProfileRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 検索語は名称のほか、取引先の識別子と登録番号に一致させる。読んだ版は監査に残す。 */
  list(query: CatalogQuery, scope?: SQL) {
    return readCatalogRevisions<TaxProfileSnapshot>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.subject.counterparty_id')=${search} OR EXISTS (SELECT 1 FROM json_each(current.snapshot_json,'$.registrations') r WHERE json_extract(r.value,'$.number')=${search})`,
        scope,
      },
      query,
    )
  }

  /** 自社か一つの取引先の、取り消していない最新の版。無ければnull。 */
  async findCurrent(subjectKey: string) {
    const [row] = await this.list(
      { history: false, offset: 0, limit: 1 },
      sql`json_extract(current.snapshot_json,'$.subject_key')=${subjectKey} AND json_extract(current.snapshot_json,'$.status')='active'`,
    )
    if (!row) return null
    const {
      record_id,
      revision,
      actor_account_id: _a,
      recorded_at: _t,
      request_id: _r,
      ...rest
    } = row
    const snapshot = taxProfileSnapshotSchema.parse({ ...rest, expected_revision: revision - 1 })
    return { id: record_id, revision, snapshot }
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, taxProfileRevisions, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(profile: TaxProfileEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: profile.snapshot, key, references })
  }
}
