import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { organizationDepartmentRevisions as departments } from "@open-base/core/database/schema/external/organization/organizations"
import {
  OrganizationChangeValue,
  type DepartmentCommand,
} from "@open-base/core/external/organization/domain/values/organization-change.value"
import type { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const storage = { table: departments, target: "organization_department" }
const parse = (row: { snapshot_json: string }) =>
  OrganizationChangeValue.departmentCommandSchema.parse(JSON.parse(row.snapshot_json))
const ofOrganization = (table: typeof departments, organizationId: string) =>
  sql`json_extract(${table.snapshotJson}, '$.organization_id') = ${organizationId}`

export class OrganizationDepartmentRepository {
  constructor(private readonly c: Context) {}

  /** 組織の部署の版を一覧する。検索語はどれかの期間の名称に一致させる。 */
  list(organizationId: string, query: CatalogQuery) {
    return this.c.var.revisions.read<DepartmentCommand>(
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
    const loaded = await this.c.var.revisions.load(departments, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /**
   * 組織のすべての部署の最新の版と、組織の部署の版の数を一度に読む。版の数は、保存までに別の要求が部署を変えて
   * いないかを `requireTreeUnchanged` で確かめるのに使う。上限を超える組織では `organization_department_limit` の失敗を返す。
   */
  async readTree(organizationId: string) {
    const latest = alias(departments, "latest")

    const newest = new QueryBuilder()
      .select({ revision: sql<number>`max(${latest.revision})` })
      .from(latest)
      .where(eq(latest.recordId, departments.recordId))

    const batch2 = await this.c.env.DB.batch<{ snapshot_json: string; revisions: number }>([
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select({ snapshot_json: departments.snapshotJson })
          .from(departments)
          .where(and(ofOrganization(departments, organizationId), eq(departments.revision, newest)))
          .limit(OrganizationChangeValue.MAX_ORGANIZATION_DEPARTMENTS + 1),
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS revisions FROM ${departments} WHERE ${ofOrganization(departments, organizationId)}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const rows = batch2[0]
    const count = batch2[1]
    const found = rows?.results ?? []

    if (found.length > OrganizationChangeValue.MAX_ORGANIZATION_DEPARTMENTS) {
      return new ConflictError("organization_department_limit")
    }

    return { departments: found.map(parse), revisions: count?.results[0]?.revisions ?? 0 }
  }

  /** 読んでから保存するまでに、組織の部署の版が増えていないことを確かめる文。 */
  requireTreeUnchanged(organizationId: string, revisions: number) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT count(*) FROM ${departments} WHERE ${ofOrganization(departments, organizationId)}) = ${revisions}`,
    )
  }

  /**
   * 部署が組織に記録されているか。保存の前に失敗の理由を返すための読み取りで、保存の時に残っていることはメモのtriggerが
   * 確かめる。組織は最初の版から変えない。
   */
  async exists(organizationId: string, id: string) {
    const statement = toD1Statement(
      this.c.env.DB,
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

    const result = (
      await this.c.env.DB.batch([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  save(department: DepartmentEntity, key: string, references: readonly D1PreparedStatement[]) {
    const command = {
      id: department.id,
      expected_revision: department.baseRevision,
      organization_id: department.organizationId,
      periods: department.periods,
      ending: department.ending,
      reason: department.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references,
    })
  }

  /**
   * 部署を全ての版ごと消し、消したことを同じバッチで監査に残す。別の組織の部署は無いものとして扱う。別の部署が親か統合先
   * として指す部署と、メモが指す部署は trigger が拒否し、他の業務からの参照は `references` で確かめる。
   */
  delete(
    command: RevisionToDelete,
    organizationId: string,
    references: readonly D1PreparedStatement[],
  ) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: ofOrganization(departments, organizationId),
      references,
    })
  }
}
