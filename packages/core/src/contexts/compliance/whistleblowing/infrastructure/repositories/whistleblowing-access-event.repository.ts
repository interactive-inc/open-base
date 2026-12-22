import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  whistleblowingAccessEvents as events,
  whistleblowingReports as reports,
} from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { WhistleblowingExclusionReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-exclusion-read.adapter"
import type { ResealSummary } from "@open-base/core/lib/crypto/reseal"

/** 監査に残す記録の参照。識別子と版だけで、中身を持たない。 */
export type WhistleblowingRecordReference = Readonly<{
  type:
    | "report"
    | "report_revision"
    | "entry"
    | "reporter_message"
    | "access_event"
    | "exclusion"
    | "employee"
  id: string
  revision: number
}>

type WhistleblowingAccessAction =
  | "submitted"
  | "followed_up"
  | "message_added"
  | "listed"
  | "read"
  | "revised"
  | "entry_appended"
  | "audit_read"
  | "excluded"
  | "exclusion_lifted"
  | "exclusions_listed"
  | "summary_read"
  | "resealed"

/** 担当者が残す操作の種類。 */
type WhistleblowingHandlerAction = Exclude<
  WhistleblowingAccessAction,
  "submitted" | "followed_up" | "message_added" | "resealed"
>

/**
 * 監査の一行。通報者の行は日だけを持ち、アカウント、要求の識別子、時刻を持たない。担当者と担当者でない人の行は
 * アカウント、要求の識別子、時刻を持つ。運用する人が暗号化し直した行は、通報と記録の参照を持たず、鍵の識別子と行の
 * 数だけを持つ。
 */
type WhistleblowingAccessEvent =
  | Readonly<{
      actor: "reporter"
      occurredOn: string
      action: "submitted" | "followed_up" | "message_added"
      reportId: string
      records: ReadonlyArray<WhistleblowingRecordReference>
    }>
  | Readonly<{
      actor: "handler" | "other"
      accountId: string
      requestId: string
      occurredAt: Date
      occurredOn: string
      action: WhistleblowingHandlerAction
      outcome: "succeeded" | "denied"
      reportId: string | null
      records: ReadonlyArray<WhistleblowingRecordReference>
    }>
  | Readonly<{
      actor: "operator"
      accountId: string
      requestId: string
      occurredAt: Date
      occurredOn: string
      action: "resealed"
      reseal: ResealSummary
    }>

/**
 * 担当者の判定（`requireWhistleblowingHandler`）が返した担当者。`employeeId` は外された通報を除くのに使う従業員、
 * `kinds` は受け持つ種類、`today` は監査に残す会社の日。資格と指定と除外を確かめる文は、認可済みの主体が持つ。
 */
export type WhistleblowingHandler = Readonly<{
  employeeId: string
  kinds: ReadonlyArray<string>
  today: string
}>

type WhistleblowingAccessEventQuery = Readonly<{
  reportId?: string
  offset: number
  limit: number
}>

/**
 * 通報の記録への読み書きと拒否の監査。Systemの監査と別の表に追記し、Systemの監査の閲覧からは読めない。読むのは
 * 担当者だけで、読んだことも同じ表に残す。
 */
export class WhistleblowingAccessEventRepository {
  constructor(private readonly c: Context) {}

  /** いまの担当者が成功させた読み書きの一行を足す文。行った人、要求、時刻は認可済みの主体から取る。 */
  prepareAccess(
    access: Readonly<{
      action: WhistleblowingHandlerAction
      occurredOn: string
      reportId: string | null
      records: ReadonlyArray<WhistleblowingRecordReference>
    }>,
  ): D1PreparedStatement {
    const actor = this.c.var.revisions.access

    return this.prepare({
      actor: "handler",
      accountId: actor.accountId,
      requestId: actor.requestId,
      occurredAt: actor.now,
      occurredOn: access.occurredOn,
      action: access.action,
      outcome: "succeeded",
      reportId: access.reportId,
      records: access.records,
    })
  }

  /** 一行を足す文。業務の保存と同じバッチに並べるか、拒否なら単独で実行する。 */
  prepare(event: WhistleblowingAccessEvent): D1PreparedStatement {
    const signed = event.actor !== "reporter"
    const reseal = event.actor === "operator" ? event.reseal : null

    const values = {
      id: this.c.var.uuid(),
      actor: event.actor,
      actorAccountId: signed ? event.accountId : null,
      requestId: signed ? event.requestId : null,
      occurredAt: signed ? event.occurredAt.toISOString() : null,
      occurredOn: event.occurredOn,
      action: event.action,
      outcome: event.actor === "handler" || event.actor === "other" ? event.outcome : "succeeded",
      reportId: event.actor === "operator" ? null : event.reportId,
      recordsJson: JSON.stringify(
        (event.actor === "operator" ? [] : event.records).map((record) => ({
          type: record.type,
          id: record.id,
          revision: record.revision,
        })),
      ),
    }

    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${events} (id, actor, actor_account_id, request_id, occurred_at, occurred_on,
        action, outcome, report_id, records_json, from_key_id, to_key_id, resealed_rows)
        VALUES (${values.id}, ${values.actor}, ${values.actorAccountId}, ${values.requestId},
        ${values.occurredAt}, ${values.occurredOn}, ${values.action}, ${values.outcome},
        ${values.reportId}, ${values.recordsJson}, ${reseal?.fromKeyId ?? null},
        ${reseal?.toKeyId ?? null}, ${reseal?.rows ?? null})`,
    )
  }

  /**
   * 担当者が監査を日の新しい順に読む。受け持つ種類の通報のうち外されていない通報の行と、通報を指さない行だけを返す。通報で絞れるが、人や部署や
   * 期間では絞らない。返す前に、読んだ行の識別子を同じ表に残し、残せなければ返さない。
   */
  async list(query: WhistleblowingAccessEventQuery, handler: WhistleblowingHandler) {
    const conditions: SQL[] = [
      sql`(${events.reportId} IS NULL OR ${events.reportId} IN (
        SELECT id FROM ${reports}
        WHERE json_extract(content_json, '$.kind') IN (SELECT value FROM json_each(${JSON.stringify(handler.kinds)}))
          AND id NOT IN (${WhistleblowingExclusionReadAdapter.excludedReportIds(handler.employeeId)})
      ))`,
    ]

    if (query.reportId !== undefined) {
      conditions.push(eq(events.reportId, query.reportId))
    }

    const result = (
      await this.c.env.DB.batch<{
        id: string
        actor: string
        actor_account_id: string | null
        request_id: string | null
        occurred_at: string | null
        occurred_on: string
        action: string
        outcome: string
        report_id: string | null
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
              actor: events.actor,
              actor_account_id: events.actorAccountId,
              request_id: events.requestId,
              occurred_at: events.occurredAt,
              occurred_on: events.occurredOn,
              action: events.action,
              outcome: events.outcome,
              report_id: events.reportId,
              records_json: events.recordsJson,
              from_key_id: events.fromKeyId,
              to_key_id: events.toKeyId,
              resealed_rows: events.resealedRows,
            })
            .from(events)
            .where(and(...conditions))
            // 通報者の行は日だけを持つ。足した順を明かさないよう、行の番号ではなく時刻と識別子で並べる。
            .orderBy(desc(events.occurredOn), sql`${events.occurredAt} DESC NULLS LAST`, events.id)
            .limit(query.limit)
            .offset(query.offset),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("whistleblowing_audit_unavailable")
    }

    const rows = result.results

    await this.c.env.DB.batch([
      ...this.c.var.revisions.access.guards,
      this.prepareAccess({
        action: "audit_read",
        occurredOn: handler.today,
        reportId: query.reportId ?? null,
        records: rows.map((row) => ({ type: "access_event" as const, id: row.id, revision: 1 })),
      }),
    ])

    return rows.map((source) => ({
      ...omitKeys(source, ["records_json"]),
      records: JSON.parse(source.records_json) as WhistleblowingRecordReference[],
    }))
  }
}
