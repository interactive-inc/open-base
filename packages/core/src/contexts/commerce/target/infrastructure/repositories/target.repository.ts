import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import {
  targetRevisions as targets,
  targetSnapshotRevisions as snapshots,
} from "@open-base/core/database/schema/commerce/target"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetScopeAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-scope.adapter"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した目標の版。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  title: z.string(),
  scope: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("company") }),
    z.strictObject({ kind: z.literal("organization"), organization_id: z.string() }),
    z.strictObject({ kind: z.literal("employee"), employee_id: z.string() }),
  ]),
  starts_on: z.string(),
  ends_on: z.string(),
  amount_yen: z.number(),
  owner_id: z.string(),
  objective: z.strictObject({ id: z.string(), revision: z.number() }).nullable().default(null),
  visibility: z.strictObject({ viewer_ids: z.array(z.string()) }).default({ viewer_ids: [] }),
  action: z.enum(["register", "amend", "cancel"]),
  reason: z.string().optional(),
  /** 登録した人の従業員。版を足しても変えない。 */
  created_by: z.string().regex(/^\S{1,128}$/),
  status: z.enum(["active", "cancelled"]),
})

const storage = { table: targets, target: null }

type TargetQuery = CatalogQuery &
  Readonly<{
    scope?: "company" | "organization" | "employee"
    organization_id?: string
    employee_id?: string
    active_on?: string
  }>

export class TargetRepository {
  constructor(private readonly c: Context) {}

  /**
   * 読む人が閲覧の範囲に入る目標だけを返す。範囲は最新の版で決めるので、範囲から外れた人には過去の版も返さない。
   * `active_on` はその日を期間に含む目標に絞る。
   */
  list(query: TargetQuery, employeeId: string) {
    const conditions: SQL[] = [
      new TargetScopeAdapter(this.c).visibleTo(sql`current.record_id`, employeeId),
    ]

    if (query.scope !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.scope.kind') = ${query.scope}`)
    }

    if (query.organization_id !== undefined) {
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.scope.organization_id') = ${query.organization_id}`,
      )
    }

    if (query.employee_id !== undefined) {
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.scope.employee_id') = ${query.employee_id}`,
      )
    }

    if (query.active_on !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.starts_on') <= ${query.active_on}
        AND json_extract(current.snapshot_json, '$.ends_on') >= ${query.active_on}`)
    }

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.title')), lower(${search})) > 0`,
        scope: sql.join(conditions, sql` AND `),
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(targets, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 目標の最新の版。 */
  async latest(id: string) {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM ${targets} WHERE record_id = ${id}
          ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  save(target: TargetEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(target),
      key,
    })
  }

  /**
   * 目標を、その目標にしか意味を持たない見込みの写しと一緒に、全ての版ごと消す。閲覧できる人なら消せ、閲覧できない目標は
   * 無いものとして扱う。
   */
  delete(command: RevisionToDelete, employeeId: string) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: new TargetScopeAdapter(this.c).visibleTo(sql`${targets.recordId}`, employeeId),
      dependents: [
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM ${snapshots} WHERE json_extract(${snapshots.snapshotJson}, '$.target_id') = ${command.id}`,
        ),
      ],
    })
  }

  private toRow(target: TargetEntity): z.infer<typeof rowSchema> {
    return {
      id: target.version.id,
      expected_revision: target.version.expected_revision,
      title: target.version.title,
      scope: target.version.scope,
      starts_on: target.version.starts_on,
      ends_on: target.version.ends_on,
      amount_yen: target.version.amount_yen,
      owner_id: target.version.owner_id,
      objective: target.version.objective,
      visibility: target.version.visibility,
      action: target.version.action,
      created_by: target.createdBy,
      status: target.status,
      reason: target.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    const stored = rowSchema.parse(JSON.parse(row.snapshot_json))

    const target = new TargetEntity({
      version: new TargetChangeValue(omitKeys(stored, ["created_by", "status"])),
      createdBy: stored.created_by,
    })

    if (target.status !== stored.status) {
      throw new Error("inconsistent target status")
    }

    return target
  }
}
