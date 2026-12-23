import { reportingInputRules } from "@open-base/core/compliance/incident/lib/reporting-input-rules"
import { incidentFields } from "@open-base/core/compliance/incident/lib/incident-fields"
import { z } from "zod"
import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import {
  IncidentNotificationAdapter,
  type IncidentReminder,
} from "@open-base/core/compliance/incident/infrastructure/adapters/incident-notification.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { incidentRevisions as incidents } from "@open-base/core/database/schema/compliance/incident"
import type { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: incidents, target: "incident" }

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 保存する事故の版。 */
const incidentRecordSchema = z.strictObject({
  id: incidentFields.id,
  expected_revision: incidentFields.revision,
  title: incidentFields.text(200),
  summary: incidentFields.text(3000),
  kind: z.enum(["leak", "loss", "damage", "unauthorized_access", "mis_sending", "other"]),
  discovered_at: incidentFields.instant,
  discoverer: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("principal"), principal_id: incidentFields.id }),
    z.strictObject({ type: z.literal("text"), description: asGiven(500) }),
  ]),
  assignee_employee_id: incidentFields.id.nullable(),
  affected_records: incidentFields.distinct(
    z.strictObject({
      owner: z.string().regex(/^[a-z][a-z0-9-]{0,49}(?:\/[a-z][a-z0-9-]{0,49})?$/u, "owner kind"),
      id: z.string().min(1).max(200).regex(/^\S+$/u, "no whitespace"),
      revision: z.number().int().positive().max(2147483647),
    }),
    200,
  ),
  affected_people: z
    .strictObject({
      estimate: z.number().int().min(0).max(1_000_000_000),
      basis: incidentFields.text(1000),
    })
    .nullable(),
  categories: reportingInputRules.incidentCategoriesSchema,
  status: z.enum(["open", "closed"]),
  reason: incidentFields.text(3000),
})

type IncidentRecord = z.infer<typeof incidentRecordSchema>

const parse = (row: { snapshot_json: string }) =>
  incidentRecordSchema.parse(JSON.parse(row.snapshot_json))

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
  incident: IncidentRecord
  revision: number
  recordedAt: string
}>

type Row = Omit<IncidentRecord, "expected_revision"> &
  Readonly<{ record_id: string; revision: number; recorded_at: string; actor_account_id: string }>

/** 一覧に返す項目。概要、発見者、影響を受けた記録、人数の見込みの根拠は詳細だけで返す。 */
function summaryOf(row: Row) {
  return {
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
  }
}

export class IncidentRepository {
  constructor(private readonly c: Context) {}

  /** 事故の最新の版を一覧し、一覧の項目だけを返す。読んだ識別子と版だけを監査に残す。 */
  async list(query: IncidentQuery) {
    const rows = await this.read(query, false)

    return rows.map(summaryOf)
  }

  /** 事故のすべての版を、記録した人と時刻とともに返す。読んだ識別子と版を監査に残す。 */
  history(id: string, query: Readonly<{ offset: number; limit: number }>) {
    return this.read({ id, ...query }, true)
  }

  /** 対応中の事故の最新の版を、期限を求めるために読む。 */
  open(query: Readonly<{ offset: number; limit: number }>) {
    return this.read({ ...query, status: "open" }, false)
  }

  private read(query: IncidentQuery, history: boolean) {
    const status = query.status
    const kind = query.kind
    const page = omitKeys(query, ["status", "kind"])

    const field = (path: string, value: string | undefined) =>
      value === undefined ? [] : [sql`json_extract(current.snapshot_json, ${path}) = ${value}`]

    const filters: SQL[] = [...field("$.status", status), ...field("$.kind", kind)]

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
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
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

    return { incident: parse(row), revision: row.revision, recordedAt: row.recorded_at }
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
  async remind(reminder: IncidentReminder) {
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
        ...notification,
        ...this.c.var.revisions.access.audit(
          "incident_reminder",
          reminder.incidentId,
          reminder.revision,
        ),
      ])

      return null
    } catch (error) {
      if (error instanceof Error && /malformed JSON/i.test(error.message)) {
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
}
