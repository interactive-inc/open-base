import { type HealthScope } from "@open-base/core/safety/health/lib/health-designation-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, desc, eq, isNull, or, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { healthAccessEvents as events } from "@open-base/core/database/schema/safety/health/health"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { ResealSummary } from "@open-base/core/lib/crypto/reseal"

/** 閲覧の記録に残す記録の参照。識別子と版だけで、中身を持たない。 */
type HealthRecordReference = Readonly<{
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

type HealthAccessAction =
  | "listed"
  | "read"
  | "recorded"
  | "audit_read"
  | "erased"
  | "retention_read"
  | "resealed"

/**
 * 閲覧の記録の一行。行った人、要求、時刻、操作、結果、範囲、対象の従業員、記録の参照だけを持つ。暗号化し直した行は、
 * 範囲、対象の従業員、記録の参照を持たず、鍵の識別子と行の数だけを持つ。
 */
type HealthAccessEvent =
  | Readonly<{
      accountId: string
      requestId: string
      occurredAt: Date
      action: Exclude<HealthAccessAction, "resealed">
      outcome: "succeeded" | "denied"
      scope: HealthScope | null
      subjectEmployeeId: string | null
      records: ReadonlyArray<HealthRecordReference>
    }>
  | Readonly<{
      accountId: string
      requestId: string
      occurredAt: Date
      action: "resealed"
      reseal: ResealSummary
    }>

type HealthAccessEventQuery = Readonly<{
  subjectEmployeeId?: string
  offset: number
  limit: number
}>

/**
 * 健康の記録への読み書きと拒否の記録。Systemの監査と別の表に追記し、Systemの監査の閲覧からは読めない。読むのは担当者
 * だけで、読んだことも同じ表に残す。
 */
export class HealthAccessEventRepository {
  constructor(private readonly c: Context) {}

  /** いまの主体が成功させた読み書きの一行を足す文。行った人、要求、時刻は認可済みの主体から取る。 */
  prepareAccess(
    access: Readonly<{
      action: Exclude<HealthAccessAction, "resealed">
      scope: HealthScope | null
      subjectEmployeeId: string | null
      records: ReadonlyArray<HealthRecordReference>
    }>,
  ): D1PreparedStatement {
    const actor = this.c.var.revisions.access

    return this.prepare({
      accountId: actor.accountId,
      requestId: actor.requestId,
      occurredAt: actor.now,
      action: access.action,
      outcome: "succeeded",
      scope: access.scope,
      subjectEmployeeId: access.subjectEmployeeId,
      records: access.records,
    })
  }

  /** 一行を足す文。業務の保存と同じバッチに並べるか、拒否なら単独で実行する。 */
  prepare(event: HealthAccessEvent): D1PreparedStatement {
    const reseal = event.action === "resealed" ? event.reseal : null
    const accessed = event.action === "resealed" ? null : event

    const records = JSON.stringify(
      (accessed?.records ?? []).map((record) => ({
        type: record.type,
        id: record.id,
        revision: record.revision,
      })),
    )

    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${events} (id, actor_account_id, request_id, occurred_at, action, outcome, scope,
        subject_employee_id, records_json, from_key_id, to_key_id, resealed_rows)
        VALUES (${this.c.var.uuid()}, ${event.accountId}, ${event.requestId},
        ${event.occurredAt.toISOString()}, ${event.action}, ${accessed?.outcome ?? "succeeded"},
        ${accessed?.scope ?? null}, ${accessed?.subjectEmployeeId ?? null}, ${records},
        ${reseal?.fromKeyId ?? null}, ${reseal?.toKeyId ?? null}, ${reseal?.rows ?? null})`,
    )
  }

  /**
   * 担当者が閲覧の記録を新しい順に読む。受け持つ範囲の行と、範囲を持たない行だけを返す。対象の従業員で絞れる。返す前に、
   * 読んだ行の識別子を同じ表に残し、残せなければ返さない。
   */
  async list(query: HealthAccessEventQuery, scopes: ReadonlySet<HealthScope>) {
    const conditions: SQL[] = [
      or(
        isNull(events.scope),
        sql`${events.scope} IN (SELECT value FROM json_each(${JSON.stringify([...scopes])}))`,
      )!,
    ]

    if (query.subjectEmployeeId !== undefined) {
      conditions.push(eq(events.subjectEmployeeId, query.subjectEmployeeId))
    }

    const result = (
      await this.c.env.DB.batch<{
        id: string
        actor_account_id: string
        request_id: string
        occurred_at: string
        action: string
        outcome: string
        scope: string | null
        subject_employee_id: string | null
        records_json: string
        from_key_id: number | null
        to_key_id: number | null
        resealed_rows: number | null
      }>([
        toD1Statement(
          this.c.env.DB,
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
              from_key_id: events.fromKeyId,
              to_key_id: events.toKeyId,
              resealed_rows: events.resealedRows,
            })
            .from(events)
            .where(and(...conditions))
            .orderBy(desc(events.occurredAt), events.id)
            .limit(query.limit)
            .offset(query.offset),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("health_audit_unavailable")
    }

    const rows = result.results

    await this.c.env.DB.batch([
      ...this.c.var.revisions.access.guards,
      this.prepareAccess({
        action: "audit_read",
        scope: null,
        subjectEmployeeId: query.subjectEmployeeId ?? null,
        records: rows.map((row) => ({ type: "access_event" as const, id: row.id, revision: 1 })),
      }),
    ])

    return rows.map((source) => ({
      ...omitKeys(source, ["records_json"]),
      records: JSON.parse(source.records_json) as HealthRecordReference[],
    }))
  }
}
