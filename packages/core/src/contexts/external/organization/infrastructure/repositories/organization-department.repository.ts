import { z } from "zod"
import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { organizationDepartmentRevisions as departments } from "@open-base/core/database/schema/external/organization"
import { DepartmentChangeValue } from "@open-base/core/external/organization/domain/values/department-change.value"
import { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  organization_id: z.string(),
  periods: z.array(
    z.strictObject({
      starts_on: z.string(),
      ends_on: z.string().nullable(),
      name: z.string(),
      parent_id: z.string().nullable(),
    }),
  ),
  ending: z
    .discriminatedUnion("type", [
      z.strictObject({ type: z.literal("closed") }),
      z.strictObject({ type: z.literal("merged"), into_id: z.string() }),
    ])
    .nullable(),
  reason: z.string().optional(),
})

/** 組織の部署を一度に読む上限。 */
const MAX_DEPARTMENTS = 500

const storage = { table: departments, target: "organization_department" }

export class OrganizationDepartmentRepository {
  constructor(private readonly c: Context) {}

  /** 組織の部署の版を一覧する。検索語はどれかの期間の名称に一致させる。 */
  list(organizationId: string, query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /**
   * 組織のすべての部署の最新の版と、組織の部署の版の数を一度に読む。版の数は、保存までに別の要求が部署を変えて
   * いないかを `save` で確かめるのに使う。上限を超える組織では `organization_department_limit` の失敗を返す。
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
          .where(
            and(this.ofOrganization(departments, organizationId), eq(departments.revision, newest)),
          )
          .limit(MAX_DEPARTMENTS + 1),
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS revisions FROM ${departments} WHERE ${this.ofOrganization(departments, organizationId)}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const rows = batch2[0]
    const count = batch2[1]
    const found = rows?.results ?? []

    if (found.length > MAX_DEPARTMENTS) {
      return new ConflictError("organization_department_limit")
    }

    return {
      departments: found.map((row) => this.restore(row)),
      revisions: count?.results[0]?.revisions ?? 0,
    }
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
            this.ofOrganization(departments, organizationId),
          ),
        ),
    )

    const result = (
      await this.c.env.DB.batch([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  /**
   * 版を一つ足す。`treeRevisions` は木を確かめたときに読んだ、組織の部署の版の数。二人が同時に別の部署を直すと、
   * それぞれは正しくても合わせた木が循環しうるので、版の数が変わっていれば同じバッチで取り消す。
   */
  save(department: DepartmentEntity, key: string, treeRevisions: number) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(department),
      key,
      references: [
        batchGuard(
          this.c.env.DB,
          sql`(SELECT count(*) FROM ${departments} WHERE ${this.ofOrganization(departments, department.version.organization_id)}) = ${treeRevisions}`,
        ),
      ],
    })
  }

  /**
   * 部署を全ての版ごと消し、消したことを同じバッチで監査に残す。別の組織の部署は無いものとして扱う。別の部署が親か統合先
   * として指す部署と、メモが指す部署は trigger が拒否する。
   */
  delete(command: RevisionToDelete, organizationId: string) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: this.ofOrganization(departments, organizationId),
    })
  }

  /** 組織の部署の版に絞る条件。 */
  private ofOrganization(table: typeof departments, organizationId: string) {
    return sql`json_extract(${table.snapshotJson}, '$.organization_id') = ${organizationId}`
  }

  private toRow(department: DepartmentEntity): z.infer<typeof rowSchema> {
    return {
      id: department.id,
      expected_revision: department.version.expected_revision,
      organization_id: department.version.organization_id,
      periods: department.version.periods,
      ending: department.version.ending,
      reason: department.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new DepartmentEntity({
      version: new DepartmentChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
