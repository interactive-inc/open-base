import { HiddenProjectIdsSql } from "@open-base/core/delivery/project/interface/queries/hidden-project-ids-sql"
import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, sql } from "drizzle-orm"
import { projectRecords, projectRevisions } from "@open-base/core/database/schema/delivery/project"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ClientProjectChangeValue } from "@open-base/core/delivery/project/domain/values/client-project-change.value"
import { ProjectReferenceSourceValue } from "@open-base/core/delivery/project/domain/values/project-reference-source.value"
import { ClientProjectEntity } from "@open-base/core/delivery/project/domain/entities/client-project.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

const sourceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("local") }),
  z.strictObject({
    kind: z.literal("external"),
    connector_id: z.string(),
    connector_revision: z.number(),
    record_revision: z.number(),
  }),
])

/** 保存した版のJSONの形。参照先の台帳、商談、終えた日、作業の区切りは、残す前に記録した版には無い。 */
const rowSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    id: z.string(),
    expected_revision: z.number(),
    reason: z.string().optional(),
    kind: z.literal("project"),
    name: z.string(),
    customer_id: z.string(),
    allocation: z
      .strictObject({
        order_id: z.string(),
        line_number: z.number(),
        quantity: z.number(),
      })
      .optional(),
    offering_id: z.string().nullable().default(null),
    opportunity_id: z.string().nullable().default(null),
    objective: z.strictObject({ id: z.string(), revision: z.number() }).optional(),
    owner_employee_id: z.string(),
    member_employee_ids: z.array(z.string()).nullable().optional(),
    handover_from_employee_id: z.string().optional(),
    description: z.string(),
    status: z.enum(["planned", "active", "completed", "cancelled"]),
    starts_on: z.string().nullable(),
    due_on: z.string().nullable(),
    completed_on: z.string().nullable().default(null),
    planned_minutes: z.number().nullable(),
    remaining_minutes: z.number().nullable(),
    work_items: z
      .array(
        z.strictObject({ id: z.string(), name: z.string(), status: z.enum(["open", "closed"]) }),
      )
      .default([]),
    reference_sources: z
      .strictObject({ customer: sourceSchema, offering: sourceSchema.nullable() })
      .optional(),
  }),
  z.strictObject({
    id: z.string(),
    expected_revision: z.number(),
    reason: z.string().optional(),
    kind: z.literal("effort"),
    project_id: z.string(),
    work_item_id: z.string().nullable().default(null),
    worked_on: z.string(),
    minutes: z.number(),
    status: z.enum(["recorded", "void"]),
  }),
])

/** 有効な工数の合計。作業の区切りの識別子ごとに分け、区切りの無い工数は空の文字で数える。 */
const effortMinutesSchema = z.record(z.string(), z.number())

type Query = Readonly<{
  kind: "project" | "effort"
  id?: string
  /** この識別子のどれかの記録。 */
  ids?: readonly string[]
  /** この状態のどれかの案件。 */
  statuses?: readonly ("planned" | "active" | "completed" | "cancelled")[]
  project_id?: string
  customer_id?: string
  opportunity_id?: string
  /** 工数を記録した従業員。 */
  employee_id?: string
  /** 工数の作業日の範囲。両端の日を含む。 */
  from?: string
  to?: string
  search?: string
  history: boolean
  offset: number
  limit: number
}>
type Row = Readonly<{
  revision: number
  employee_id: string
  snapshot_json: string
  recorded_at: string
  request_id: string
  actor_account_id: string
  reason: string | null
  effort_minutes: string | null
  baseline_minutes: number | null
}>

/** 案件と工数の版を保存する。工数の版を足せるのは記録した本人だけにする。 */
export class ClientProjectRepository {
  constructor(private readonly c: Context) {}

  private get hidden() {
    return new HiddenProjectIdsSql().execute({
      employeeId: this.c.var.revisions.access.employeeId ?? null,
    })
  }

  /**
   * 案件か工数を、記録の識別子の順に一覧する。先に一ページの版を選び、工数の合計は残った案件の分だけを読む。飛ばす案件の
   * 工数まで足すと、後ろのページほど遅くなる。
   */
  async list(query: Query) {
    const db = this.c.env.DB

    // 作業日だけで絞るときは、その日の工数を読む。従業員も決まっていれば、その人の工数から読む方が少ない。
    const isFoundByDay =
      query.employee_id === undefined && (query.from !== undefined || query.to !== undefined)

    const isFoundByVersion =
      isFoundByDay ||
      query.statuses !== undefined ||
      query.customer_id !== undefined ||
      query.opportunity_id !== undefined ||
      query.project_id !== undefined

    // 索引は、取引先と商談と案件と案件の状態と作業日が版に、種類と従業員が記録にある。統計の無いSQLiteは件数を見ずに読む順を選ぶので、
    // どちらから読むかを結合の順で決める。
    const source = isFoundByVersion
      ? sql`${projectRevisions} v CROSS JOIN ${projectRecords} r ON r.id = v.record_id`
      : sql`${projectRecords} r CROSS JOIN ${projectRevisions} v ON v.record_id = r.id`

    const filter = and(
      sql`r.kind = ${query.kind}`,
      sql`coalesce(v.project_id, v.record_id) NOT IN (${this.hidden})`,
      query.history
        ? undefined
        : sql`v.revision = (SELECT max(latest.revision) FROM ${projectRevisions} latest WHERE latest.record_id = r.id)`,
      query.id === undefined ? undefined : sql`r.id = ${query.id}`,
      query.ids === undefined
        ? undefined
        : sql`r.id IN (SELECT value FROM json_each(${JSON.stringify(query.ids)}))`,
      // 種類の条件は、案件の版だけの索引の条件と同じ文にする。違う書き方をすると索引が使われない。
      query.statuses === undefined
        ? undefined
        : sql`json_extract(v.snapshot_json, '$.kind') = 'project'
            AND json_extract(v.snapshot_json, '$.status') IN (SELECT value FROM json_each(${JSON.stringify(query.statuses)}))`,
      query.project_id === undefined ? undefined : sql`v.project_id = ${query.project_id}`,
      query.customer_id === undefined ? undefined : sql`v.customer_id = ${query.customer_id}`,
      query.opportunity_id === undefined
        ? undefined
        : sql`json_extract(v.snapshot_json, '$.opportunity_id') = ${query.opportunity_id}`,
      query.employee_id === undefined ? undefined : sql`r.employee_id = ${query.employee_id}`,
      query.from === undefined
        ? undefined
        : sql`json_extract(v.snapshot_json, '$.worked_on') >= ${query.from}`,
      query.to === undefined
        ? undefined
        : sql`json_extract(v.snapshot_json, '$.worked_on') <= ${query.to}`,
      query.search === undefined
        ? undefined
        : sql`instr(lower(json_extract(v.snapshot_json, '$.name')), lower(${query.search})) > 0`,
    )

    const statement = toD1Statement(
      db,
      sql`
      SELECT v.revision, r.employee_id, v.snapshot_json, v.recorded_at, v.request_id, v.actor_account_id, v.reason,
        CASE WHEN r.kind = 'project' AND ${Number(query.history)} = 0 THEN (
          SELECT json_group_object(work_item_id, minutes) FROM (
            SELECT coalesce(json_extract(e.snapshot_json, '$.work_item_id'), '') AS work_item_id,
              sum(json_extract(e.snapshot_json, '$.minutes')) AS minutes
            FROM project_current e
            WHERE e.project_id = r.id AND e.kind = 'effort' AND json_extract(e.snapshot_json, '$.status') = 'recorded'
            GROUP BY 1
          )
        ) END AS effort_minutes,
        CASE WHEN r.kind = 'project' THEN (
          SELECT json_extract(initial.snapshot_json, '$.planned_minutes') FROM ${projectRevisions} initial
          WHERE initial.record_id = r.id AND initial.revision = 1
        ) END AS baseline_minutes
      FROM (
        SELECT r.id, v.revision FROM ${source} WHERE ${filter}
        ORDER BY r.id, v.revision DESC LIMIT ${query.limit} OFFSET ${query.offset}
      ) page
      CROSS JOIN ${projectRecords} r ON r.id = page.id
      CROSS JOIN ${projectRevisions} v ON v.record_id = page.id AND v.revision = page.revision
      ORDER BY page.id, page.revision DESC
    `,
    )

    const result = (await db.batch<Row>([statement, ...this.c.var.revisions.access.guards]))[0]

    return result!.results.map((row) => this.present(row))
  }

  async load(command: ClientProjectChangeValue) {
    if (command.expected_revision === 0) {
      return null
    }

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT v.snapshot_json FROM ${projectRevisions} v JOIN ${projectRecords} r ON r.id=v.record_id WHERE r.id=${command.id} AND r.kind=${command.action.kind} AND v.revision=${command.expected_revision} AND coalesce(v.project_id, v.record_id) NOT IN (${this.hidden}) AND (r.kind<>'effort' OR r.employee_id=${this.c.var.revisions.employeeId})`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const prior = result?.results[0]

    if (!prior) {
      return new ConflictError("client_project_write_conflict")
    }

    return this.restore(prior.snapshot_json)
  }

  /** 再認証した管理者が、退職した責任者から引き継ぐ限定案件の版を指定する。 */
  async forHandover(id: string, revision: number, owner: string) {
    const result = await this.c.env.DB.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${projectRevisions}
        WHERE record_id = ${id} AND revision = ${revision} AND owner_employee_id = ${owner}
        AND json_extract(snapshot_json, '$.member_employee_ids') IS NOT NULL`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const row = result[0]?.results[0]

    return row ? this.restore(row.snapshot_json) : null
  }

  /** 案件の最新の版。 */
  async latest(id: string) {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT v.snapshot_json FROM ${projectRevisions} v JOIN ${projectRecords} r ON r.id = v.record_id
          WHERE r.id = ${id} AND r.kind = 'project' AND r.id NOT IN (${this.hidden}) ORDER BY v.revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row.snapshot_json) : null
  }

  /** 案件の工数の最新の版が、作業の区切りのどれかを指しているか。取り消した工数も、戻せるので数える。 */
  async hasEffortOn(projectId: string, workItemIds: ReadonlyArray<string>) {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM project_current effort WHERE effort.project_id = ${projectId}
        AND json_extract(effort.snapshot_json, '$.work_item_id') IN (SELECT value FROM json_each(${JSON.stringify(workItemIds)})))`,
    )
  }

  /** 割当の合計が受注の明細の数量を超えないことを、保存と同じバッチで確かめる文。 */
  private requireCapacity(
    allocation: { order_id: string; line_number: number; quantity: number },
    limit: number,
  ) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT coalesce(sum(json_extract(snapshot_json,'$.allocation.quantity')),0) FROM project_current
          WHERE json_extract(snapshot_json,'$.allocation.order_id')=${allocation.order_id}
          AND json_extract(snapshot_json,'$.allocation.line_number')=${allocation.line_number}
          AND json_extract(snapshot_json,'$.status')<>'cancelled')+${allocation.quantity}<=${limit}`,
    )
  }

  async save(entity: ClientProjectEntity, key: string) {
    const db = this.c.env.DB
    const snapshot = JSON.stringify(this.toRow(entity))

    const create = toD1Statement(
      db,
      this.c.var.database.insert(projectRecords).values({
        id: entity.id,
        kind: entity.version.action.kind,
        employeeId: this.c.var.revisions.employeeId,
      }),
    )

    // 工数の記録は本人の記録にだけ版を足せる。条件に合わないと record_id が NULL になり、追記は失敗する。
    const scope =
      entity.version.action.kind === "effort"
        ? sql`${entity.version.action.project_id} NOT IN (${this.hidden})`
        : entity.handoverFrom
          ? sql`EXISTS (SELECT 1 FROM ${projectRevisions} previous WHERE previous.record_id = r.id
            AND previous.revision = ${entity.revision - 1} AND previous.owner_employee_id = ${entity.handoverFrom}
            AND json_extract(previous.snapshot_json, '$.member_employee_ids') IS NOT NULL)`
          : sql`r.id NOT IN (${this.hidden})`

    const append = toD1Statement(
      db,
      sql`
      INSERT INTO ${projectRevisions}
        (record_id, revision, actor_account_id, idempotency_key, reason, recorded_at, request_id, snapshot_json)
      VALUES (
        (SELECT r.id FROM ${projectRecords} r
         WHERE r.id = ${entity.id} AND ${scope} AND r.kind = ${entity.version.action.kind} AND (r.kind != 'effort' OR r.employee_id = ${this.c.var.revisions.employeeId})),
        ${entity.revision}, ${this.c.var.revisions.access.accountId}, ${key}, ${entity.version.reason ?? null}, ${this.c.var.revisions.access.now.toISOString()}, ${this.c.var.revisions.access.requestId}, ${snapshot}
      )
    `,
    )

    const writes = entity.version.expected_revision === 0 ? [create, append] : [append]

    const action = entity.version.action

    const capacity =
      action.kind === "project" && action.allocation && entity.orderedQuantity !== null
        ? [this.requireCapacity(action.allocation, entity.orderedQuantity)]
        : []

    const audit =
      entity.handoverFrom && action.kind === "project"
        ? this.c.var.revisions.access.audit({
            targetType: "project_handover",
            targetId: entity.id,
            revision: entity.revision,
            action: "project.owner.transferred",
            before: { owner_employee_id: entity.handoverFrom },
            after: { owner_employee_id: action.owner_employee_id },
          })
        : []

    try {
      await db.batch([...this.c.var.revisions.access.guards, ...capacity, ...writes, ...audit])

      return { id: entity.id, revision: entity.revision }
    } catch (error) {
      const replay = await this.replay(key, entity.version, entity.handoverFrom)

      if (replay !== null) {
        return replay
      }

      if (error instanceof Error && error.message.includes("order_reference_invalid")) {
        return new ConflictError("order_reference_invalid", undefined, { cause: error })
      }

      if (capacity.length && error instanceof Error && /malformed JSON/i.test(error.message)) {
        return new ConflictError("project_allocation_exceeded", undefined, {
          cause: error,
        })
      }

      if (
        !(error instanceof Error) ||
        !/constraint|client_project_revision_conflict/i.test(error.message)
      ) {
        return new UnavailableError("client_project_write_unavailable", undefined, { cause: error })
      }

      return new ConflictError("client_project_write_conflict", undefined, { cause: error })
    }
  }

  /**
   * 案件か工数を全ての版ごと消し、記録の行も同じバッチで消す。誰の工数でも消せ、
   * 種類の違う記録は無いものとして扱う。工数が残る案件はtriggerが削除を拒否する。
   */
  delete(kind: "project" | "effort", command: RevisionToDelete) {
    const db = this.c.env.DB

    return this.c.var.revisions.delete(
      { table: projectRevisions, target: null },
      {
        id: command.id,
        expected_revision: command.expected_revision,
        owner: sql`coalesce(${projectRevisions.projectId}, ${projectRevisions.recordId}) NOT IN (${this.hidden}) AND EXISTS (SELECT 1 FROM ${projectRecords} record WHERE record.id = ${projectRevisions.recordId}
          AND record.kind = ${kind})`,
        trailing: [
          toD1Statement(
            db,
            sql`DELETE FROM ${projectRecords} WHERE ${projectRecords.id} = ${command.id} AND ${projectRecords.kind} = ${kind}`,
          ),
        ],
      },
    )
  }

  async replay(key: string, command: ClientProjectChangeValue, handoverFrom: string | null = null) {
    const scope = handoverFrom
      ? sql`json_extract(snapshot_json, '$.handover_from_employee_id') = ${handoverFrom}`
      : sql`coalesce(project_id, record_id) NOT IN (${this.hidden})`

    const statement = toD1Statement(
      this.c.env.DB,
      sql`SELECT record_id AS id, revision, snapshot_json FROM ${projectRevisions} WHERE actor_account_id = ${this.c.var.revisions.access.accountId} AND idempotency_key = ${key} AND ${scope}`,
    )

    const result = (
      await this.c.env.DB.batch<{ id: string; revision: number; snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const prior = result?.results[0]

    if (prior === undefined) {
      return null
    }

    const stored = this.restore(prior.snapshot_json)

    if (stored instanceof ApplicationError) {
      return stored
    }

    if (stored.handoverFrom !== handoverFrom || !stored.version.equals(command)) {
      return new ConflictError("idempotency_key_reused")
    }

    return { id: prior.id, revision: prior.revision }
  }

  private present(row: Row) {
    const entity = this.restore(row.snapshot_json)

    // 保存した版を読めなければ、一覧の全体を中断する。
    if (entity instanceof ApplicationError) {
      throw entity
    }

    const command = this.toRow(entity)
    const record = omitKeys(command, ["expected_revision", "reason"])

    const minutes =
      row.effort_minutes === null ? null : effortMinutesSchema.parse(JSON.parse(row.effort_minutes))

    const actual =
      minutes === null ? null : Object.values(minutes).reduce((total, value) => total + value, 0)

    const forecast =
      command.kind === "project" && actual !== null && command.remaining_minutes !== null
        ? actual + command.remaining_minutes
        : null

    return {
      ...record,
      revision: row.revision,
      ...(command.kind === "effort"
        ? { employee_id: row.employee_id }
        : { created_by_employee_id: row.employee_id }),
      recorded_at: row.recorded_at,
      request_id: row.request_id,
      actor_account_id: row.actor_account_id,
      reason: row.reason,
      ...(command.kind === "project"
        ? {
            work_items: command.work_items.map((item) => ({
              ...item,
              actual_minutes: minutes === null ? null : (minutes[item.id] ?? 0),
            })),
            baseline_minutes: row.baseline_minutes,
            actual_minutes: actual,
            forecast_minutes: forecast,
            variance_minutes:
              forecast !== null && command.planned_minutes !== null
                ? forecast - command.planned_minutes
                : null,
          }
        : {}),
    }
  }

  private toRow(entity: ClientProjectEntity): z.infer<typeof rowSchema> {
    const action = entity.version.action

    if (action.kind === "effort") {
      return {
        id: entity.id,
        expected_revision: entity.version.expected_revision,
        reason: entity.version.reason,
        kind: action.kind,
        project_id: action.project_id,
        work_item_id: action.work_item_id,
        worked_on: action.worked_on,
        minutes: action.minutes,
        status: action.status,
      }
    }

    return {
      id: entity.id,
      expected_revision: entity.version.expected_revision,
      reason: entity.version.reason,
      kind: action.kind,
      name: action.name,
      customer_id: action.customer_id,
      allocation: action.allocation,
      offering_id: action.offering_id,
      opportunity_id: action.opportunity_id,
      objective: action.objective,
      owner_employee_id: action.owner_employee_id,
      member_employee_ids: action.member_employee_ids,
      handover_from_employee_id: entity.handoverFrom ?? undefined,
      description: action.description,
      status: action.status,
      starts_on: action.starts_on,
      due_on: action.due_on,
      completed_on: action.completed_on,
      planned_minutes: action.planned_minutes,
      remaining_minutes: action.remaining_minutes,
      work_items: action.work_items,
      ...(entity.sources
        ? {
            reference_sources: {
              customer: this.toSourceRow(entity.sources.customer),
              offering: entity.sources.offering ? this.toSourceRow(entity.sources.offering) : null,
            },
          }
        : {}),
    }
  }

  private toSourceRow(source: ProjectReferenceSourceValue): z.infer<typeof sourceSchema> {
    return source.external
      ? {
          kind: "external",
          connector_id: source.external.connector_id,
          connector_revision: source.external.connector_revision,
          record_revision: source.external.record_revision,
        }
      : { kind: "local" }
  }

  private restore(snapshotJson: string): ClientProjectEntity | UnavailableError {
    const stored: unknown = JSON.parse(snapshotJson)

    if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
      return new UnavailableError("invalid_project_snapshot")
    }

    const row = rowSchema.parse(stored)

    if (row.kind === "effort") {
      return new ClientProjectEntity({
        version: new ClientProjectChangeValue(row),
        sources: null,
        orderedQuantity: null,
      })
    }

    const command = new ClientProjectChangeValue(
      omitKeys(row, ["reference_sources", "handover_from_employee_id"]),
    )

    // 台帳を残す前の版は、どの参照もこのアプリの台帳で確かめている。
    const sources = row.reference_sources
      ? {
          customer: this.toSource(row.reference_sources.customer),
          offering: row.reference_sources.offering
            ? this.toSource(row.reference_sources.offering)
            : null,
        }
      : {
          customer: new ProjectReferenceSourceValue({ external: null }),
          offering: row.offering_id ? new ProjectReferenceSourceValue({ external: null }) : null,
        }

    if (Boolean(row.offering_id) !== Boolean(sources.offering)) {
      return new UnavailableError("invalid_project_snapshot")
    }

    return new ClientProjectEntity({
      version: command,
      sources,
      orderedQuantity: null,
      handoverFrom: row.handover_from_employee_id,
    })
  }

  private toSource(row: z.infer<typeof sourceSchema>) {
    return new ProjectReferenceSourceValue({
      external: row.kind === "external" ? omitKeys(row, ["kind"]) : null,
    })
  }
}
