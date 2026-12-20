import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { organizationDepartmentRevisions as departments } from "@open-base/core/database/schema/external/organization/organizations"
import {
  departmentCommandSchema,
  MAX_ORGANIZATION_DEPARTMENTS,
  type DepartmentCommand,
} from "@open-base/core/external/organization/domain/organization-command"
import type { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"

const storage = { table: departments, target: "organization_department" }
const parse = (row: { snapshot_json: string }) =>
  departmentCommandSchema.parse(JSON.parse(row.snapshot_json))
const ofOrganization = (table: typeof departments, organizationId: string) =>
  sql`json_extract(${table.snapshotJson}, '$.organization_id') = ${organizationId}`

export class OrganizationDepartmentRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 組織の部署の版を一覧する。検索語はどれかの期間の名称に一致させる。 */
  list(organizationId: string, query: CatalogQuery) {
    return readCatalogRevisions<DepartmentCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.periods') period WHERE instr(lower(json_extract(period.value, '$.name')), lower(${search})) > 0)`,
        scope: sql`json_extract(current.snapshot_json, '$.organization_id') = ${organizationId}`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, departments, {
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
   * 組織のすべての部署の最新の版と、組織の部署の版の数を一度に読む。版の数は、保存までに別の要求が部署を変えて
   * いないかを `requireTreeUnchanged` で確かめるのに使う。上限を超える組織では `overflow` を返す。
   */
  async readTree(organizationId: string) {
    const { db, guards } = this.c
    const latest = alias(departments, "latest")
    const newest = new QueryBuilder()
      .select({ revision: sql<number>`max(${latest.revision})` })
      .from(latest)
      .where(eq(latest.recordId, departments.recordId))
    const [rows, count] = await db.batch<{ snapshot_json: string; revisions: number }>([
      toD1Statement(
        db,
        new QueryBuilder()
          .select({ snapshot_json: departments.snapshotJson })
          .from(departments)
          .where(and(ofOrganization(departments, organizationId), eq(departments.revision, newest)))
          .limit(MAX_ORGANIZATION_DEPARTMENTS + 1),
      ),
      toD1Statement(
        db,
        sql`SELECT count(*) AS revisions FROM ${departments} WHERE ${ofOrganization(departments, organizationId)}`,
      ),
      ...guards,
    ])
    const found = rows?.results ?? []
    if (found.length > MAX_ORGANIZATION_DEPARTMENTS) return "overflow" as const
    return { departments: found.map(parse), revisions: count?.results[0]?.revisions ?? 0 }
  }

  /** 読んでから保存するまでに、組織の部署の版が増えていないことを確かめる文。 */
  requireTreeUnchanged(organizationId: string, revisions: number) {
    return batchGuard(
      this.c.db,
      sql`(SELECT count(*) FROM ${departments} WHERE ${ofOrganization(departments, organizationId)}) = ${revisions}`,
    )
  }

  /**
   * 部署が組織に記録されているか。保存の前に失敗の理由を返すための読み取りで、保存の時に残っていることはメモのtriggerが
   * 確かめる。組織は最初の版から変えない。
   */
  async exists(organizationId: string, id: string) {
    const statement = toD1Statement(
      this.c.db,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(departments)
        .where(
          and(
            eq(departments.recordId, id),
            eq(departments.revision, 1),
            ofOrganization(departments, organizationId),
          ),
        ),
    )
    const [result] = await this.c.db.batch([statement, ...this.c.guards])
    return (result?.results.length ?? 0) > 0
  }

  save(department: DepartmentEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, {
      command: department.snapshot,
      key,
      references,
    })
  }

  /**
   * 部署を全ての版ごと消し、消したことを同じバッチで監査に残す。別の組織の部署は無いものとして扱う。別の部署が親か統合先
   * として指す部署と、メモが指す部署は trigger が拒否し、他の業務からの参照は `references` で確かめる。
   */
  delete(
    command: CatalogDeletionCommand,
    organizationId: string,
    references: readonly D1PreparedStatement[],
  ) {
    return deleteCatalogRecord(this.c, storage, {
      ...command,
      owner: ofOrganization(departments, organizationId),
      references,
    })
  }
}
