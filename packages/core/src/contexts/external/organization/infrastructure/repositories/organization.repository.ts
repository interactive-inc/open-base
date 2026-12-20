import { and, eq, ne, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { organizationRevisions as organizations } from "@open-base/core/database/schema/external/organization/organizations"
import {
  organizationCommandSchema,
  type OrganizationCommand,
} from "@open-base/core/external/organization/domain/organization-command"
import type { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: organizations, target: "organization" }
const parse = (row: { snapshot_json: string }) =>
  organizationCommandSchema.parse(JSON.parse(row.snapshot_json))

export class OrganizationRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 検索語は名称、別名、法人番号に一致させる。読んだ識別子と版を監査に残す。 */
  list(query: CatalogQuery) {
    return readCatalogRevisions<OrganizationCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`(EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.aliases') alias WHERE instr(lower(alias.value), lower(${search})) > 0) OR json_extract(current.snapshot_json, '$.corporate_number') = ${search})`,
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と最新の版を読む。 */
  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, organizations, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 組織が記録されているか。組織の版は消さないので、一度確かめれば保存の時にも残っている。 */
  async exists(id: string) {
    const statement = toD1Statement(
      this.c.db,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(organizations)
        .where(eq(organizations.recordId, id))
        .limit(1),
    )
    const [result] = await this.c.db.batch([statement, ...this.c.guards])
    return (result?.results.length ?? 0) > 0
  }

  /** 別の組織の最新の版が同じ法人番号を持つか。 */
  async isCorporateNumberTaken(id: string, corporateNumber: string) {
    const statement = toD1Statement(
      this.c.db,
      sql`SELECT EXISTS ${this.taken(id, corporateNumber)} AS taken`,
    )
    const [result] = await this.c.db.batch<{ taken: number }>([statement, ...this.c.guards])
    return result?.results[0]?.taken === 1
  }

  /** 別の組織の最新の版が同じ法人番号を持たないことを、保存と同じバッチで確かめる文。 */
  requireCorporateNumberFree(id: string, corporateNumber: string) {
    return batchGuard(this.c.db, sql`NOT EXISTS ${this.taken(id, corporateNumber)}`)
  }

  private taken(id: string, corporateNumber: string) {
    const latest = alias(organizations, "latest")
    const newest = new QueryBuilder()
      .select({ revision: sql<number>`max(${latest.revision})` })
      .from(latest)
      .where(eq(latest.recordId, organizations.recordId))
    return new QueryBuilder()
      .select({ one: sql`1` })
      .from(organizations)
      .where(
        and(
          ne(organizations.recordId, id),
          sql`json_extract(${organizations.snapshotJson}, '$.corporate_number') = ${corporateNumber}`,
          eq(organizations.revision, newest),
        ),
      )
  }

  save(organization: OrganizationEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, {
      command: organization.snapshot,
      key,
      references,
    })
  }
}
