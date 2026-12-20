import { sql, type SQL } from "drizzle-orm"
import { privacyProvisionRevisions as provisions } from "@open-base/core/database/schema/compliance/privacy/privacy"
import {
  MAX_PRIVACY_DISCLOSURE_RECORDS,
  storedPrivacyProvisionSchema,
  type StoredPrivacyProvision,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import type { PrivacyProvisionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-provision.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: provisions, target: "privacy_provision" }
const parse = (row: { snapshot_json: string }) =>
  storedPrivacyProvisionSchema.parse(JSON.parse(row.snapshot_json))

/** 記録の本人。社外の人物か従業員。 */
export type PrivacyProvisionSubject =
  | Readonly<{ type: "person"; person_id: string }>
  | Readonly<{ type: "employee"; employee_id: string }>

export type PrivacyProvisionQuery = Omit<CatalogQuery, "search"> &
  Readonly<{
    person_id?: string
    employee_id?: string
    organization_id?: string
    direction?: StoredPrivacyProvision["direction"]
  }>

/** 本人を含む記録か。`snapshot` は表の別名の記録の列。 */
function ofSubject(snapshot: SQL, subject: PrivacyProvisionSubject) {
  const [path, value] =
    subject.type === "person"
      ? ["$.person_id", subject.person_id]
      : ["$.employee_id", subject.employee_id]
  return sql`EXISTS (SELECT 1 FROM json_each(${snapshot}, '$.subjects') subject
    WHERE json_extract(subject.value, '$.type') = ${subject.type}
      AND json_extract(subject.value, ${path}) = ${value})`
}

export class PrivacyProvisionRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 第三者提供と受領の記録を一覧する。本人、相手の組織、向きで絞り、読んだ識別子と版だけを監査に残す。 */
  list(query: PrivacyProvisionQuery) {
    const { person_id, employee_id, organization_id, direction, ...page } = query
    const snapshot = sql`current.snapshot_json`
    const filters: SQL[] = [
      ...(person_id === undefined ? [] : [ofSubject(snapshot, { type: "person", person_id })]),
      ...(employee_id === undefined
        ? []
        : [ofSubject(snapshot, { type: "employee", employee_id })]),
      ...(organization_id === undefined
        ? []
        : [
            sql`json_extract(current.snapshot_json, '$.counterparty.organization_id') = ${organization_id}`,
          ]),
      ...(direction === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.direction') = ${direction}`]),
    ]
    return readCatalogRevisions<StoredPrivacyProvision>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, provisions, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /**
   * 本人を含む記録の最新の版の識別子と版。開示の書き出しで、参照として残す。上限を一つ超えて読み、超えたかを返す。
   */
  async referencesOf(subject: PrivacyProvisionSubject) {
    const [rows] = await this.c.db.batch<{ id: string; revision: number }>([
      toD1Statement(
        this.c.db,
        sql`SELECT current.record_id AS id, current.revision AS revision FROM ${provisions} current
          WHERE current.revision = (SELECT max(v.revision) FROM ${provisions} v WHERE v.record_id = current.record_id)
            AND ${ofSubject(sql`current.snapshot_json`, subject)}
          ORDER BY current.record_id LIMIT ${MAX_PRIVACY_DISCLOSURE_RECORDS + 1}`,
      ),
      ...this.c.guards,
    ])
    return rows?.results ?? []
  }

  /** 識別子と版を指定して記録を書き出す。返す前に、書き出した識別子と版を監査に残す。 */
  async export(references: ReadonlyArray<{ id: string; revision: number }>) {
    if (references.length === 0) return []
    const [rows] = await this.c.db.batch<{ snapshot_json: string; revision: number }>([
      toD1Statement(
        this.c.db,
        sql`SELECT current.snapshot_json AS snapshot_json, current.revision AS revision
          FROM ${provisions} current
          JOIN json_each(${JSON.stringify(references)}) picked
            ON current.record_id = json_extract(picked.value, '$.id')
           AND current.revision = json_extract(picked.value, '$.revision')
          ORDER BY current.record_id`,
      ),
      ...this.c.guards,
    ])
    await this.c.disclose("privacy_provision_disclosure", references)
    return (rows?.results ?? []).map((row) => {
      const { expected_revision: _, ...record } = parse(row)
      return { ...record, revision: row.revision }
    })
  }

  save(provision: PrivacyProvisionEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: provision.snapshot, key, references })
  }
}
