import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import {
  targetRevisions as targets,
  targetSnapshotRevisions as snapshots,
} from "@open-base/core/database/schema/commerce/target"
import type { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetScopeSql } from "@open-base/core/commerce/target/infrastructure/lib/target-scope-sql"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const id = z.uuid().lowercase()

const revision = z.number().int().min(1).max(2147483647)

const expectedRevision = z.number().int().min(0).max(2147483646)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(1000).optional()

/** 円の整数。浮動小数点の端数を持たない。 */
const yen = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

/** 一つの目標に指定できる閲覧者の上限。 */
const MAX_TARGET_VIEWERS = 50

const scope = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("company") }),
  z.strictObject({ kind: z.literal("organization"), organization_id: id }),
  z.strictObject({ kind: z.literal("employee"), employee_id: id }),
])

/** 保存した目標の版。 */
const snapshotSchema = z
  .strictObject({
    id,
    expected_revision: expectedRevision,
    title: z.string().trim().min(1).max(200),
    scope,
    starts_on: date,
    ends_on: date,
    amount_yen: yen,
    owner_id: id,
    objective: z.strictObject({ id, revision }).nullable().default(null),
    visibility: z
      .strictObject({
        viewer_ids: z
          .array(id)
          .max(MAX_TARGET_VIEWERS)
          .refine((values) => new Set(values).size === values.length, "duplicate viewer"),
      })
      .default({ viewer_ids: [] }),
    action: z.enum(["register", "amend", "cancel"]),
    reason,
    /** 登録した人の従業員。版を足しても変えない。 */
    created_by: z.uuid(),
    status: z.enum(["active", "cancelled"]),
  })
  .refine((value) => value.starts_on <= value.ends_on, "invalid target")

type TargetSnapshot = z.infer<typeof snapshotSchema>

const storage = { table: targets, target: null }
const parse = (row: { snapshot_json: string }) =>
  snapshotSchema.parse(JSON.parse(row.snapshot_json))

type TargetQuery = CatalogQuery &
  Readonly<{
    scope?: "company" | "organization" | "employee"
    organization_id?: string
    employee_id?: string
    active_on?: string
  }>

/** 目標の最新の版。 */
type TargetLatest = Readonly<{ revision: number; record: TargetSnapshot }>

export class TargetRepository {
  static revisionOf(entity: TargetEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      title: entity.title,
      scope: entity.scope,
      starts_on: entity.startsOn,
      ends_on: entity.endsOn,
      amount_yen: entity.amountYen,
      owner_id: entity.ownerId,
      objective: entity.objective,
      visibility: entity.visibility,
      action: entity.action,
      created_by: entity.createdBy,
      status: entity.status,
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

  constructor(private readonly c: Context) {}

  /**
   * 読む人が閲覧の範囲に入る目標だけを返す。範囲は最新の版で決めるので、範囲から外れた人には過去の版も返さない。
   * `active_on` はその日を期間に含む目標に絞る。
   */
  list(query: TargetQuery, employeeId: string) {
    const conditions: SQL[] = [TargetScopeSql.visible(sql`current.record_id`, employeeId)]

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

    return this.c.var.revisions.read<TargetSnapshot>(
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

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { record: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 目標の最新の版。 */
  async latest(id: string): Promise<TargetLatest | null> {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${targets} WHERE record_id = ${id}
          ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? { revision: row.revision, record: parse(row) } : null
  }

  save(target: TargetEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: TargetRepository.revisionOf(target),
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
      owner: TargetScopeSql.visible(sql`${targets.recordId}`, employeeId),
      dependents: [
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM ${snapshots} WHERE json_extract(${snapshots.snapshotJson}, '$.target_id') = ${command.id}`,
        ),
      ],
    })
  }
}
