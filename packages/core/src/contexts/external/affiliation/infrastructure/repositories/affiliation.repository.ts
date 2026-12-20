import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { affiliationRevisions as affiliations } from "@open-base/core/database/schema/external/affiliation/affiliations"
import {
  affiliationCommandSchema,
  MAX_PERSON_AFFILIATIONS,
  type AffiliationCommand,
} from "@open-base/core/external/affiliation/domain/affiliation-command"
import type { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"

const storage = { table: affiliations, target: "affiliation" }
const parse = (row: { snapshot_json: string }) =>
  affiliationCommandSchema.parse(JSON.parse(row.snapshot_json))

export type AffiliationQuery = CatalogQuery &
  Readonly<{ person_id?: string; organization_id?: string; department_id?: string }>

export class AffiliationRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 所属の版を一覧する。人物、組織、部署で絞り、検索語は役職に一致させる。読んだ識別子と版を監査に残す。 */
  list(query: AffiliationQuery) {
    const { person_id, organization_id, department_id, ...page } = query
    const filters: SQL[] = [
      ...(person_id === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.person_id') = ${person_id}`]),
      ...(organization_id === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.organization_id') = ${organization_id}`]),
      ...(department_id === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.department_id') = ${department_id}`]),
    ]
    return readCatalogRevisions<AffiliationCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.title'), '')), lower(${search})) > 0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, affiliations, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 人物のすべての所属の最新の版を読む。上限を超える人物では `overflow` を返す。 */
  async readOfPerson(personId: string) {
    const latest = alias(affiliations, "latest")
    const newest = new QueryBuilder()
      .select({ revision: sql<number>`max(${latest.revision})` })
      .from(latest)
      .where(eq(latest.recordId, affiliations.recordId))
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        new QueryBuilder()
          .select({ snapshot_json: affiliations.snapshotJson })
          .from(affiliations)
          .where(
            and(
              sql`json_extract(${affiliations.snapshotJson}, '$.person_id') = ${personId}`,
              eq(affiliations.revision, newest),
            ),
          )
          .limit(MAX_PERSON_AFFILIATIONS + 1),
      ),
      ...this.c.guards,
    ])
    const rows = result?.results ?? []
    if (rows.length > MAX_PERSON_AFFILIATIONS) return "overflow" as const
    return rows.map(parse)
  }

  /** 所属の最新の版の状態。記録が無ければ null。 */
  async readStatus(id: string) {
    const [result] = await this.c.db.batch<{ status: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT json_extract(snapshot_json, '$.status') AS status FROM ${affiliations}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const status = result?.results[0]?.status
    return status === "active" || status === "voided" ? status : null
  }

  save(affiliation: AffiliationEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, {
      command: affiliation.snapshot,
      key,
      references,
    })
  }

  /**
   * 所属を全ての版ごと消し、消したことを同じバッチで監査に残す。役割とメモが指す所属と、別の所属が異動先として指す所属は
   * trigger が拒否し、連絡先からの参照は `references` で確かめる。
   */
  delete(command: CatalogDeletionCommand, references: readonly D1PreparedStatement[]) {
    return deleteCatalogRecord(this.c, storage, { ...command, references })
  }
}
