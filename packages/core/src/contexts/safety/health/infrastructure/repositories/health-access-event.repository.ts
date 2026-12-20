import { and, desc, eq, isNull, or, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { healthAccessEvents as events } from "@open-base/core/database/schema/safety/health/health"
import type { HealthScope } from "@open-base/core/safety/health/domain/health-command"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 閲覧の記録に残す記録の参照。識別子と版だけで、中身を持たない。 */
export type HealthRecordReference = Readonly<{
  type:
    | "checkup"
    | "interview"
    | "stress_check_round"
    | "stress_check_result"
    | "access_event"
    | "employee"
  id: string
  revision: number
}>

export type HealthAccessAction =
  | "listed"
  | "read"
  | "recorded"
  | "audit_read"
  | "erased"
  | "retention_read"

/** 閲覧の記録の一行。行った人、要求、時刻、操作、結果、範囲、対象の従業員、記録の参照だけを持つ。 */
export type HealthAccessEvent = Readonly<{
  accountId: string
  requestId: string
  occurredAt: Date
  action: HealthAccessAction
  outcome: "succeeded" | "denied"
  scope: HealthScope | null
  subjectEmployeeId: string | null
  records: ReadonlyArray<HealthRecordReference>
}>

/**
 * 担当者の読み書きの文脈。合成側が担当者であることを確かめてから作る。`guards` は資格、在籍、指定が保存の時にも変わって
 * いないことを確かめる文、`scopes` は受け持つ範囲、`record` は閲覧の記録の一行を足す文を作る。
 */
export type HealthHandlerContext = Readonly<{
  db: D1Database
  guards: ReadonlyArray<D1PreparedStatement>
  accountId: string
  employeeId: string
  requestId: string
  now: Date
  scopes: ReadonlyArray<HealthScope>
  record: (
    action: HealthAccessAction,
    scope: HealthScope | null,
    subjectEmployeeId: string | null,
    records: ReadonlyArray<HealthRecordReference>,
  ) => D1PreparedStatement
}>

export type HealthAccessEventQuery = Readonly<{
  subjectEmployeeId?: string
  offset: number
  limit: number
}>

/**
 * 健康の記録への読み書きと拒否の記録。Systemの監査と別の表に追記し、Systemの監査の閲覧からは読めない。読むのは担当者
 * だけで、読んだことも同じ表に残す。
 */
export class HealthAccessEventRepository {
  constructor(private readonly c: Readonly<{ db: D1Database }>) {}

  /** 一行を足す文。業務の保存と同じバッチに並べるか、拒否なら単独で実行する。 */
  prepare(event: HealthAccessEvent): D1PreparedStatement {
    const records = JSON.stringify(
      event.records.map((record) => ({
        type: record.type,
        id: record.id,
        revision: record.revision,
      })),
    )
    return toD1Statement(
      this.c.db,
      sql`INSERT INTO ${events} (id, actor_account_id, request_id, occurred_at, action, outcome, scope,
        subject_employee_id, records_json)
        VALUES (${crypto.randomUUID()}, ${event.accountId}, ${event.requestId},
        ${event.occurredAt.toISOString()}, ${event.action}, ${event.outcome}, ${event.scope},
        ${event.subjectEmployeeId}, ${records})`,
    )
  }

  /**
   * 担当者が閲覧の記録を新しい順に読む。受け持つ範囲の行と、範囲を持たない行だけを返す。対象の従業員で絞れる。返す前に、
   * 読んだ行の識別子を同じ表に残し、残せなければ返さない。
   */
  async list(query: HealthAccessEventQuery, handler: HealthHandlerContext) {
    const conditions: SQL[] = [
      or(
        isNull(events.scope),
        sql`${events.scope} IN (SELECT value FROM json_each(${JSON.stringify(handler.scopes)}))`,
      )!,
    ]
    if (query.subjectEmployeeId !== undefined)
      conditions.push(eq(events.subjectEmployeeId, query.subjectEmployeeId))
    const [result] = await this.c.db.batch<{
      id: string
      actor_account_id: string
      request_id: string
      occurred_at: string
      action: string
      outcome: string
      scope: string | null
      subject_employee_id: string | null
      records_json: string
    }>([
      toD1Statement(
        this.c.db,
        new QueryBuilder()
          .select({
            id: events.id,
            actor_account_id: events.actorAccountId,
            request_id: events.requestId,
            occurred_at: events.occurredAt,
            action: events.action,
            outcome: events.outcome,
            scope: events.scope,
            subject_employee_id: events.subjectEmployeeId,
            records_json: events.recordsJson,
          })
          .from(events)
          .where(and(...conditions))
          .orderBy(desc(events.occurredAt), events.id)
          .limit(query.limit)
          .offset(query.offset),
      ),
      ...handler.guards,
    ])
    if (!result) throw new Error("health_audit_unavailable")
    const rows = result.results
    await this.c.db.batch([
      ...handler.guards,
      handler.record(
        "audit_read",
        null,
        query.subjectEmployeeId ?? null,
        rows.map((row) => ({ type: "access_event" as const, id: row.id, revision: 1 })),
      ),
    ])
    return rows.map(({ records_json, ...row }) => ({
      ...row,
      records: JSON.parse(records_json) as HealthRecordReference[],
    }))
  }
}
