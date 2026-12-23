import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { projectRecords, projectRevisions } from "@open-base/core/database/schema/work/project"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ClientProjectEntity } from "@open-base/core/work/project/domain/entities/client-project.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

const id = z.uuid()

const name = z.string().trim().min(1).max(200)

const minutes = z.number().int().min(0).max(60000000)

const common = {
  id: id,
  expected_revision: z.number().int().min(0).max(2147483646),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
}

/** 保存した版の内容。参照先の台帳は別に持つ。 */
const snapshotSchema = z.discriminatedUnion("kind", [
  z
    .strictObject({
      ...common,
      kind: z.literal("project"),
      name: name,
      customer_id: id,
      allocation: z
        .strictObject({
          order_id: id,
          line_number: z.number().int().min(1).max(50),
          quantity: z.number().int().min(1).max(1000000),
        })
        .optional(),
      offering_id: id.nullable().default(null),
      objective: z
        .strictObject({
          id: id,
          revision: z.number().int().min(1).max(2147483647),
        })
        .optional(),
      owner_employee_id: id,
      description: z.string().trim().max(3000),
      status: z.enum(["planned", "active", "completed", "cancelled"]),
      starts_on: z.iso.date().nullable(),
      due_on: z.iso.date().nullable(),
      planned_minutes: minutes.nullable(),
      remaining_minutes: minutes.nullable(),
    })
    .refine(
      (item) => item.starts_on === null || item.due_on === null || item.starts_on <= item.due_on,
    ),
  z.strictObject({
    ...common,
    kind: z.literal("effort"),
    project_id: id,
    worked_on: z.iso.date(),
    minutes: z.number().int().min(1).max(1440),
    status: z.enum(["recorded", "void"]),
  }),
])

/** 版の内容。記録した版と、その版を足した依頼を比べるときに使う。 */
export type ClientProjectSnapshot = z.infer<typeof snapshotSchema>

type Query = Readonly<{
  kind: ClientProjectSnapshot["kind"]
  id?: string
  project_id?: string
  customer_id?: string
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
  actual_minutes: number | null
  baseline_minutes: number | null
}>

export class ClientProjectRepository {
  constructor(private readonly c: Context) {}

  async list(query: Query) {
    const db = this.c.env.DB

    const source = query.history
      ? sql`${projectRecords} r JOIN ${projectRevisions} v ON r.id = v.record_id`
      : sql`project_current v JOIN ${projectRecords} r ON r.id = v.record_id`

    const statement = toD1Statement(
      db,
      sql`
      SELECT v.revision, r.employee_id, v.snapshot_json, v.recorded_at, v.request_id, v.actor_account_id, v.reason,
        CASE WHEN r.kind = 'project' AND ${Number(query.history)} = 0 THEN (
          SELECT coalesce(sum(json_extract(e.snapshot_json, '$.minutes')), 0)
          FROM project_current e
          WHERE e.project_id = r.id AND e.kind = 'effort' AND json_extract(e.snapshot_json, '$.status') = 'recorded'
        ) END AS actual_minutes,
        CASE WHEN r.kind = 'project' THEN (
          SELECT json_extract(initial.snapshot_json, '$.planned_minutes') FROM ${projectRevisions} initial
          WHERE initial.record_id = r.id AND initial.revision = 1
        ) END AS baseline_minutes
      FROM ${source}
      WHERE r.kind = ${query.kind}
        ${query.id === undefined ? sql`` : sql`AND r.id = ${query.id}`}
        ${query.project_id === undefined ? sql`` : sql`AND v.project_id = ${query.project_id}`}
        ${query.customer_id === undefined ? sql`` : sql`AND v.customer_id = ${query.customer_id}`}
        ${query.search === undefined ? sql`` : sql`AND instr(lower(json_extract(v.snapshot_json, '$.name')), lower(${query.search})) > 0`}
      ORDER BY r.id, v.revision DESC LIMIT ${query.limit} OFFSET ${query.offset}
    `,
    )

    const result = (await db.batch<Row>([statement, ...this.c.var.revisions.access.guards]))[0]

    return result!.results.map((row) => this.present(row))
  }

  async load(command: ClientProjectSnapshot) {
    if (command.expected_revision === 0) {
      return null
    }

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT v.snapshot_json FROM ${projectRevisions} v JOIN ${projectRecords} r ON r.id=v.record_id WHERE r.id=${command.id} AND r.kind=${command.kind} AND v.revision=${command.expected_revision} AND (r.kind<>'effort' OR r.employee_id=${this.c.var.revisions.employeeId})`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const prior = result?.results[0]

    if (!prior) {
      return new ConflictError("client_project_write_conflict")
    }

    return ClientProjectEntity.restore(JSON.parse(prior.snapshot_json))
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
    const command = this.toFields(entity)
    const db = this.c.env.DB
    const snapshot = JSON.stringify(this.toRecord(entity))
    const revision = command.expected_revision + 1

    const create = toD1Statement(
      db,
      this.c.var.database.insert(projectRecords).values({
        id: command.id,
        kind: command.kind,
        employeeId: this.c.var.revisions.employeeId,
      }),
    )

    // 工数の記録は本人の記録にだけ版を足せる。条件に合わないと record_id が NULL になり、追記は失敗する。
    const append = toD1Statement(
      db,
      sql`
      INSERT INTO ${projectRevisions}
        (record_id, revision, actor_account_id, idempotency_key, reason, recorded_at, request_id, snapshot_json)
      VALUES (
        (SELECT r.id FROM ${projectRecords} r
         WHERE r.id = ${command.id} AND r.kind = ${command.kind} AND (r.kind != 'effort' OR r.employee_id = ${this.c.var.revisions.employeeId})),
        ${revision}, ${this.c.var.revisions.access.accountId}, ${key}, ${command.reason ?? null}, ${this.c.var.revisions.access.now.toISOString()}, ${this.c.var.revisions.access.requestId}, ${snapshot}
      )
    `,
    )

    const writes = command.expected_revision === 0 ? [create, append] : [append]

    const capacity =
      entity.allocation && entity.orderedQuantity !== null
        ? [this.requireCapacity(entity.allocation, entity.orderedQuantity)]
        : []

    try {
      await db.batch([...this.c.var.revisions.access.guards, ...capacity, ...writes])

      return { id: command.id, revision }
    } catch (error) {
      const replay = await this.replay(key, command)

      if (replay !== null) {
        return replay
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
  delete(kind: ClientProjectSnapshot["kind"], command: RevisionToDelete) {
    const db = this.c.env.DB

    return this.c.var.revisions.delete(
      { table: projectRevisions, target: null },
      {
        id: command.id,
        expected_revision: command.expected_revision,
        owner: sql`EXISTS (SELECT 1 FROM ${projectRecords} record WHERE record.id = ${projectRevisions.recordId}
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

  async replay(key: string, command: ClientProjectSnapshot) {
    const statement = toD1Statement(
      this.c.env.DB,
      sql`SELECT record_id AS id, revision, snapshot_json FROM ${projectRevisions} WHERE actor_account_id = ${this.c.var.revisions.access.accountId} AND idempotency_key = ${key}`,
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

    const stored = ClientProjectEntity.restore(JSON.parse(prior.snapshot_json))

    if (stored instanceof ApplicationError) {
      return stored
    }

    if (!sameJson(this.toFields(stored), command)) {
      return new ConflictError("idempotency_key_reused")
    }

    return { id: prior.id, revision: prior.revision }
  }

  private present(row: Row) {
    const entity = ClientProjectEntity.restore(JSON.parse(row.snapshot_json))

    // 保存した版を読めなければ、一覧の全体を中断する。
    if (entity instanceof ApplicationError) {
      throw entity
    }

    const command = this.toRecord(entity)
    const record = omitKeys(command, ["expected_revision", "reason"])
    const actual = row.actual_minutes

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
  private toFields(entity: ClientProjectEntity) {
    return snapshotSchema.parse(
      entity.kind === "project"
        ? {
            kind: entity.kind,
            name: entity.name,
            customer_id: entity.customerId,
            offering_id: entity.offeringId,
            owner_employee_id: entity.ownerEmployeeId,
            description: entity.description,
            status: entity.status,
            starts_on: entity.startsOn,
            due_on: entity.dueOn,
            planned_minutes: entity.plannedMinutes,
            remaining_minutes: entity.remainingMinutes,
            id: entity.id,
            expected_revision: entity.baseRevision,
            allocation: entity.allocation,
            objective: entity.objective,
            reason: entity.reason,
          }
        : {
            kind: entity.kind,
            project_id: entity.projectId,
            worked_on: entity.workedOn,
            minutes: entity.minutes,
            status: entity.status,
            id: entity.id,
            expected_revision: entity.baseRevision,
            reason: entity.reason,
          },
    )
  }
  private toRecord(entity: ClientProjectEntity) {
    const fields = this.toFields(entity)

    return entity.provenance ? { ...fields, reference_sources: entity.provenance } : fields
  }
}
