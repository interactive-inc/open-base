import { z } from "zod"
import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { IncidentNotificationAdapter } from "@open-base/core/compliance/incident/infrastructure/adapters/incident-notification.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { incidentRevisions as incidents } from "@open-base/core/database/schema/compliance/incident"
import { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"
import { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"

const storage = { table: incidents, target: "incident" }

/** 保存する事故の版。 */
const incidentRecordSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  title: z.string(),
  summary: z.string(),
  kind: z.enum(["leak", "loss", "damage", "unauthorized_access", "mis_sending", "other"]),
  discovered_at: z.string(),
  discoverer: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("principal"), principal_id: z.string() }),
    z.strictObject({ type: z.literal("text"), description: z.string() }),
  ]),
  assignee_employee_id: z.string().nullable(),
  affected_records: z.array(
    z.strictObject({
      owner: z.string(),
      id: z.string(),
      revision: z.number(),
    }),
  ),
  affected_people: z
    .strictObject({
      estimate: z.number(),
      basis: z.string(),
    })
    .nullable(),
  categories: z.strictObject({
    special_care: z.boolean(),
    financial_damage: z.boolean(),
    unlawful_purpose: z.boolean(),
    over_thousand: z.boolean(),
  }),
  status: z.enum(["open", "closed"]),
  reason: z.string(),
})

type IncidentRecord = z.infer<typeof incidentRecordSchema>

/** 一覧の絞り込み。名前や本文では検索しない。 */
type IncidentQuery = Readonly<{
  id?: string
  status?: IncidentRecord["status"]
  kind?: IncidentRecord["kind"]
  offset: number
  limit: number
}>

/** 書き込みの前に読む、事故の最新の版。 */
type IncidentState = Readonly<{
  incident: IncidentEntity
  revision: number
  recordedAt: string
}>

type Row = Omit<IncidentRecord, "expected_revision"> &
  Readonly<{ record_id: string; revision: number; recorded_at: string; actor_account_id: string }>

export class IncidentRepository {
  constructor(private readonly c: Context) {}

  /**
   * 事故の最新の版を一覧する。概要、発見者、影響を受けた記録、人数の見込みの根拠は詳細だけで返す。読んだ識別子と版だけを
   * 監査に残す。
   */
  async list(query: IncidentQuery) {
    const rows = await this.read(query, false)

    return rows.map((row) => ({
      id: row.id,
      revision: row.revision,
      title: row.title,
      kind: row.kind,
      status: row.status,
      discovered_at: row.discovered_at,
      assignee_employee_id: row.assignee_employee_id,
      affected_people_estimate: row.affected_people?.estimate ?? null,
      categories: row.categories,
      recorded_at: row.recorded_at,
    }))
  }

  /** 事故のすべての版を、記録した人と時刻とともに返す。読んだ識別子と版を監査に残す。 */
  history(id: string, query: Readonly<{ offset: number; limit: number }>) {
    return this.read({ id, ...query }, true)
  }

  /** 対応中の事故の最新の版を、期限を求めるために読む。 */
  async open(query: Readonly<{ offset: number; limit: number }>) {
    const rows = await this.read({ ...query, status: "open" }, false)

    return rows.map((row) => this.fromRecord(row))
  }

  private read(query: IncidentQuery, history: boolean) {
    const page = omitKeys(query, ["status", "kind"])

    const field = (path: string, value: string | undefined) =>
      value === undefined ? [] : [sql`json_extract(current.snapshot_json, ${path}) = ${value}`]

    const filters: SQL[] = [...field("$.status", query.status), ...field("$.kind", query.kind)]

    return this.c.var.revisions.read<IncidentRecord>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      { ...page, history },
    ) as Promise<Row[]>
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(incidents, { id, key, compare: "latest" }))
      .replay

    return {
      replay: replay ? this.restore(replay) : null,
      state: await this.readState(id),
    }
  }

  /** 事故の最新の版。記録が無ければ null。 */
  async readState(id: string): Promise<IncidentState | null> {
    const rows = (
      await this.c.env.DB.batch<{
        revision: number
        recorded_at: string
        snapshot_json: string
      }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, recorded_at, snapshot_json FROM ${incidents}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    if (!row) {
      return null
    }

    return { incident: this.restore(row), revision: row.revision, recordedAt: row.recorded_at }
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${incidents.revision}) FROM ${incidents} WHERE ${incidents.recordId} = ${id}) = ${revision}`,
    )
  }

  /**
   * 担当者に期限を知らせる通知の文を、読んだ事故の版が最新のままであることを確かめる文と、知らせたことの監査と
   * 同じバッチで実行する。読んだ後に事故の版が増えていれば何もせず競合を返す。
   */
  async remind(
    reminder: Readonly<{
      incidentId: string
      revision: number
      deadline: "preliminary" | "final" | "gdpr"
      dueOn: string
      accountId: string
      publicationKey: string
    }>,
  ) {
    const notification = new IncidentNotificationAdapter(this.c).publication(
      reminder,
      this.c.var.revisions.access.now,
    )

    if (notification instanceof Error) {
      return new UnavailableError("incident_notification_unavailable", undefined, {
        cause: notification,
      })
    }

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        this.requireRevision(reminder.incidentId, reminder.revision),
        ...notification.map((statement) => toD1Statement(this.c.env.DB, statement)),
        ...this.c.var.revisions.access.audit({
          targetType: "incident_reminder",
          targetId: reminder.incidentId,
          revision: reminder.revision,
          action: "incident_reminder.record.saved",
        }),
      ])

      return null
    } catch (error) {
      if (isAbortedByGuard(error, "recipient_not_found")) {
        return new ConflictError("incident_assignee_unavailable", undefined, { cause: error })
      }

      if (isAbortedByGuard(error)) {
        return new ConflictError("catalog_write_conflict", undefined, { cause: error })
      }

      throw error
    }
  }

  save(incident: IncidentEntity, key: string) {
    const command = {
      id: incident.id,
      expected_revision: incident.baseRevision,
      title: incident.title,
      summary: incident.summary,
      kind: incident.kind,
      discovered_at: incident.discoveredAt,
      discoverer: incident.discoverer,
      assignee_employee_id: incident.assigneeEmployeeId,
      affected_records: incident.affectedRecords,
      affected_people: incident.affectedPeople,
      categories: incident.categories,
      status: incident.status,
      reason: incident.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }

  /** 一覧で読んだ行から事故の版を組み立てる。 */
  private fromRecord(record: Row) {
    return IncidentEntity.from(
      new IncidentChange({
        id: record.id,
        expected_revision: record.revision - 1,
        title: record.title,
        summary: record.summary,
        kind: record.kind,
        discovered_at: record.discovered_at,
        discoverer: record.discoverer,
        assignee_employee_id: record.assignee_employee_id,
        affected_records: record.affected_records,
        affected_people: record.affected_people,
        categories: record.categories,
        status: record.status,
        reason: record.reason,
      }),
    )
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = incidentRecordSchema.parse(JSON.parse(stored.snapshot_json))

    return IncidentEntity.from(new IncidentChange(row))
  }
}
