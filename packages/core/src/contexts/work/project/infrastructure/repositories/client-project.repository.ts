import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/d1"
import {
  projectRecords,
  projectRevisions,
} from "@open-base/core/database/schema/work/project/projects"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ClientProjectEntity } from "@open-base/core/work/project/domain/entities/client-project.entity"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import type { ClientProjectCommand } from "@open-base/core/work/project/domain/client-project-command"
import { ClientProjectError } from "@open-base/core/work/project/domain/errors"
import { prepareSystemAuditEventAppend } from "@open-base/core/system/audit/interface/operations/prepare-system-audit-event-append"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"

type Context = CatalogStorageContext & Readonly<{ employeeId: string }>
type Query = Readonly<{
  kind: ClientProjectCommand["kind"]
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
    const db = this.c.db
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
    const [result] = await db.batch<Row>([statement, ...this.c.guards])
    const records = result!.results.map((row) => this.present(row))
    await this.c.disclose(
      "client_project_record",
      records.map(({ id, revision }) => ({ id, revision })),
    )
    return records
  }

  async load(command: ClientProjectCommand) {
    if (command.expected_revision === 0) return null
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT v.snapshot_json FROM ${projectRevisions} v JOIN ${projectRecords} r ON r.id=v.record_id WHERE r.id=${command.id} AND r.kind=${command.kind} AND v.revision=${command.expected_revision} AND (r.kind<>'effort' OR r.employee_id=${this.c.employeeId})`,
      ),
      ...this.c.guards,
    ])
    const prior = result?.results[0]
    if (!prior) throw new ClientProjectError(409, "client_project_write_conflict")
    return ClientProjectEntity.restore(JSON.parse(prior.snapshot_json))
  }
  requireCapacity(
    allocation: { order_id: string; line_number: number; quantity: number },
    limit: number,
  ) {
    return toD1Statement(
      this.c.db,
      sql`
          SELECT CASE WHEN coalesce(sum(json_extract(snapshot_json,'$.allocation.quantity')),0)+${allocation.quantity}<=${limit}
          THEN 1 ELSE json_extract('', '$') END AS ok
          FROM project_current
          WHERE json_extract(snapshot_json,'$.allocation.order_id')=${allocation.order_id}
          AND json_extract(snapshot_json,'$.allocation.line_number')=${allocation.line_number}
          AND json_extract(snapshot_json,'$.status')<>'cancelled'
 `,
    )
  }
  async save(entity: ClientProjectEntity, key: string, references: readonly D1PreparedStatement[]) {
    const { command } = entity
    const db = this.c.db
    const snapshot = JSON.stringify(entity.snapshot())
    const revision = command.expected_revision + 1
    const create = toD1Statement(
      db,
      drizzle(db)
        .insert(projectRecords)
        .values({ id: command.id, kind: command.kind, employeeId: this.c.employeeId }),
    )
    // 工数の記録は本人の記録にだけ版を足せる。条件に合わないと record_id が NULL になり、追記は失敗する。
    const append = toD1Statement(
      db,
      sql`
      INSERT INTO ${projectRevisions}
        (record_id, revision, actor_account_id, idempotency_key, reason, recorded_at, request_id, snapshot_json)
      VALUES (
        (SELECT r.id FROM ${projectRecords} r
         WHERE r.id = ${command.id} AND r.kind = ${command.kind} AND (r.kind != 'effort' OR r.employee_id = ${this.c.employeeId})),
        ${revision}, ${this.c.accountId}, ${key}, ${command.reason ?? null}, ${this.c.now.toISOString()}, ${this.c.requestId}, ${snapshot}
      )
    `,
    )
    const writes = command.expected_revision === 0 ? [create, append] : [append]
    const event = createAuditEvent({
      actorAccountId: this.c.accountId,
      action: "client_project.record.saved",
      targetType: "client_project_record",
      targetId: command.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: JSON.stringify({ kind: command.kind, revision, request_id: this.c.requestId }),
      occurredAt: this.c.now,
    })
    if (event instanceof Error)
      throw new ClientProjectError(503, "client_project_audit_unavailable")
    const audit = prepareSystemAuditEventAppend({ database: db, event })
    try {
      await db.batch([...this.c.guards, ...references, ...writes, ...audit])
      return { id: command.id, revision }
    } catch (error) {
      const replay = await this.replay(key, command)
      if (replay !== null) return replay
      if (references.length && error instanceof Error && /malformed JSON/i.test(error.message))
        throw new ClientProjectError(409, "client_project_reference_unavailable")
      if (
        !(error instanceof Error) ||
        !/constraint|client_project_revision_conflict/i.test(error.message)
      )
        throw new ClientProjectError(503, "client_project_write_unavailable")
      throw new ClientProjectError(409, "client_project_write_conflict")
    }
  }

  /**
   * 案件か工数を全ての版ごと消し、記録の行も同じバッチで消して、消したことを監査に残す。工数は記録した本人のものだけを
   * 消せ、他の人の工数と種類の違う記録は無いものとして扱う。工数が残る案件はtriggerが削除を拒否する。工程と作業報告など
   * 他の業務からの参照は、合成側が用意した文（`references`）を同じバッチで先に流して確かめる。
   */
  delete(
    kind: ClientProjectCommand["kind"],
    command: CatalogDeletionCommand,
    references: readonly D1PreparedStatement[] = [],
  ) {
    const db = this.c.db
    return deleteCatalogRecord(
      this.c,
      { table: projectRevisions, target: "client_project" },
      {
        ...command,
        owner: sql`EXISTS (SELECT 1 FROM ${projectRecords} record WHERE record.id = ${projectRevisions.recordId}
          AND record.kind = ${kind} AND (record.kind <> 'effort' OR record.employee_id = ${this.c.employeeId}))`,
        references,
        trailing: [
          toD1Statement(
            db,
            sql`DELETE FROM ${projectRecords} WHERE ${projectRecords.id} = ${command.id} AND ${projectRecords.kind} = ${kind}`,
          ),
        ],
      },
    )
  }

  async replay(key: string, command: ClientProjectCommand) {
    const statement = toD1Statement(
      this.c.db,
      sql`SELECT record_id AS id, revision, snapshot_json FROM ${projectRevisions} WHERE actor_account_id = ${this.c.accountId} AND idempotency_key = ${key}`,
    )
    const [result] = await this.c.db.batch<{ id: string; revision: number; snapshot_json: string }>(
      [statement, ...this.c.guards],
    )
    const prior = result?.results[0]
    if (prior === undefined) return null
    if (
      JSON.stringify(ClientProjectEntity.restore(JSON.parse(prior.snapshot_json)).command) !==
      JSON.stringify(command)
    )
      throw new ClientProjectError(409, "idempotency_key_reused")
    return { id: prior.id, revision: prior.revision }
  }

  private present(row: Row) {
    const command = ClientProjectEntity.restore(JSON.parse(row.snapshot_json)).snapshot()
    const { expected_revision: _, reason: __, ...record } = command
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
}
