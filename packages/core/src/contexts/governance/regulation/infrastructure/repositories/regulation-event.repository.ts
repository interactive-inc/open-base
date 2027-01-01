import { RegulationAttachmentAdapter } from "@open-base/core/governance/regulation/infrastructure/adapters/regulation-attachment.adapter"
import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, asc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  regulationEvents as events,
  regulationRevisions as regulations,
} from "@open-base/core/database/schema/governance/regulation"
import { RegulationEventEntity } from "@open-base/core/governance/regulation/domain/entities/regulation-event.entity"
import { RegulationRenewalAdapter } from "@open-base/core/governance/regulation/infrastructure/adapters/regulation-renewal.adapter"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"

const columns = {
  id: events.id,
  regulation_id: events.regulationId,
  revision: events.revision,
  kind: events.kind,
  occurred_on: events.occurredOn,
  method: events.method,
  target_employee_ids_json: events.targetEmployeeIdsJson,
  document_json: events.documentJson,
  note: events.note,
  employee_id: events.employeeId,
  retracts_id: events.retractsId,
  recorded_at: events.recordedAt,
}

/** `columns` で読む一行。 */
type Row = Readonly<{
  id: string
  regulation_id: string
  revision: number
  kind: "notified" | "filed" | "consulted" | "reminded" | "retracted"
  occurred_on: string
  target_employee_ids_json: string | null
  document_json: string | null
  method: "posting" | "delivery" | "electronic" | null
  note: string | null
  employee_id: string | null
  retracts_id: string | null
  recorded_at: string
}>

/** 規程の手続きの記録。追記だけで、取消も新しい記録として足す。 */
export class RegulationEventRepository {
  constructor(private readonly c: Context) {}

  /** 規程のすべての手続きの記録を、記録した順に読む。同じ時刻の記録は追記した順に並べる。 */
  async list(regulationId: string): Promise<RegulationEventEntity[]> {
    const result = (
      await this.c.env.DB.batch<Row>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select(columns)
            .from(events)
            .where(eq(events.regulationId, regulationId))
            .orderBy(asc(events.recordedAt), sql`rowid`),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("regulation_events_unavailable")
    }

    return result.results.map((row) => this.restore(row))
  }

  private restore(row: Row) {
    return new RegulationEventEntity({
      ...row,
      document: row.document_json
        ? (JSON.parse(row.document_json) as RegulationEventEntity["document"])
        : undefined,
      target_employee_ids:
        row.target_employee_ids_json === null
          ? undefined
          : (JSON.parse(row.target_employee_ids_json) as string[]),
    })
  }

  /** 同じ冪等キーで記録した手続きの記録。 */
  async replay(key: string): Promise<RegulationEventEntity | null> {
    const result = (
      await this.c.env.DB.batch<Row>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select(columns)
            .from(events)
            .where(
              and(
                eq(events.actorAccountId, this.c.var.revisions.access.accountId),
                eq(events.idempotencyKey, key),
              ),
            ),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  /**
   * 手続きの記録を足す。読んだ後に規程の版が増えていれば、同じバッチの検査で取り消す。確定の版、更新の担当者、
   * 取り消す記録はtriggerでも確かめる。`reminder` は知らせる更新の担当者で、Systemの通知を記録と同じバッチで足す。
   */
  async save(
    event: RegulationEventEntity,
    headRevision: number,
    key: string,
    reminder: Readonly<{ title: string; accountId: string }> | null,
  ): Promise<RegulationEventEntity | ConflictError | UnavailableError> {
    const notification = reminder
      ? new RegulationRenewalAdapter(this.c).notify({
          now: this.c.var.revisions.access.now,
          regulationId: event.regulation_id,
          eventId: event.id,
          title: reminder.title,
          accountId: reminder.accountId,
        })
      : []

    if (notification instanceof Error) {
      return new UnavailableError("regulation_notification_unavailable", undefined, {
        cause: notification,
      })
    }

    const document = event.document
      ? await new RegulationAttachmentAdapter(this.c).documents({
          added: [event.document],
          accountId: this.c.var.revisions.access.accountId,
          now: this.c.var.revisions.access.now,
        })
      : []

    if (document instanceof Error) {
      return document
    }

    const unchanged = batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${regulations.revision}) FROM ${regulations} WHERE ${regulations.recordId} = ${event.regulation_id}) = ${headRevision}`,
    )

    const names = [
      events.id,
      events.regulationId,
      events.revision,
      events.kind,
      events.occurredOn,
      events.method,
      events.targetEmployeeIdsJson,
      events.documentJson,
      events.note,
      events.employeeId,
      events.retractsId,
      events.actorAccountId,
      events.requestId,
      events.idempotencyKey,
      events.recordedAt,
    ].map((column) => sql.identifier(column.name))

    const values = [
      event.id,
      event.regulation_id,
      event.revision,
      event.kind,
      event.occurred_on,
      event.method,
      event.target_employee_ids ? JSON.stringify(event.target_employee_ids) : null,
      event.document ? JSON.stringify(event.document) : null,
      event.note,
      event.employee_id,
      event.retracts_id,
      this.c.var.revisions.access.accountId,
      this.c.var.revisions.access.requestId,
      key,
      event.recorded_at,
    ]

    const insert = toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${events} (${sql.join(names, sql`, `)}) VALUES (${sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )})`,
    )

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        unchanged,
        ...document,
        insert,
        ...notification.map((statement) => toD1Statement(this.c.env.DB, statement)),
        ...this.c.var.revisions.access.audit({
          targetType: "regulation_event",
          targetId: event.regulation_id,
          revision: event.revision,
          action: "regulation_event.record.saved",
        }),
      ])

      return event
    } catch (error) {
      if (isAbortedByGuard(error, "recipient_not_found")) {
        return new ConflictError("regulation_renewal_owner_unavailable", undefined, {
          cause: error,
        })
      }

      if (
        error instanceof Error &&
        /malformed JSON|regulation_event_rejected|constraint/i.test(error.message)
      ) {
        return new ConflictError("regulation_changed")
      }

      throw error
    }
  }
}
