import {
  AuditExportTooLargeError,
  AuditUnavailableError,
  InvalidAuditCursorError,
  InvalidAuditQueryError,
} from "@open-base/core/company/audit/domain/errors"
import { AuditCsvValue } from "@open-base/core/company/audit/domain/values/audit-csv.value"
import { AuditCursorValue } from "@open-base/core/company/audit/domain/values/audit-cursor.value"
import type { AuditEventDetailValue } from "@open-base/core/company/audit/domain/values/audit-event-detail.value"
import { AuditEventFiltersValue } from "@open-base/core/company/audit/domain/values/audit-event-filters.value"
import type { AuditEventSummaryValue } from "@open-base/core/company/audit/domain/values/audit-event-summary.value"
import type { CompanyAuditEventValue } from "@open-base/core/company/audit/domain/values/company-audit-event.value"
import { AuditDetailAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit-detail.adapter"
import { AuditExportAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit-export.adapter"
import { AuditSummaryPageAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit-summary-page.adapter"
import {
  CompanyPayloadTooLargeError,
  CompanyUnavailableError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import {
  auditEventEmployeeContexts,
  auditLogs,
} from "@open-base/core/database/schema/company/audit/audit"
import { companyAuditEventAppends } from "@open-base/core/database/schema/company/audit/audit-appends"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"

const filtersSchema = z.custom<AuditEventFiltersValue>(
  (value) => value instanceof AuditEventFiltersValue,
)

const searchQuerySchema = z.strictObject({
  limit: z.number().int().min(1).max(100),
  cursor: z.string().nullable(),
  filters: filtersSchema,
})

const exportQuerySchema = z.strictObject({ filters: filtersSchema })

type SearchQuery = Readonly<{
  limit: number
  cursor: string | null
  filters: AuditEventFiltersValue
}>

type EventPage = Readonly<{
  items: ReadonlyArray<AuditEventSummaryValue>
  nextCursor: string | null
  previousCursor: string | null
}>

/** Companyの監査の追記と照会。照会は一覧、一件の全文、書き出しの三つ。 */
export class CompanyAuditEvents {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async append(record: CompanyAuditEventValue): Promise<void> {
    try {
      const results = await this.c.env.DB.batch([...this.prepareAppend(record)])

      if (results.length !== 2 || results.some((result) => !result.success)) {
        throw new Error("audit append did not succeed")
      }
    } catch (error) {
      throw this.toFailure(error)
    }
  }

  async search(query: SearchQuery): Promise<EventPage> {
    const parsed = this.parseQuery(searchQuerySchema, query)
    const cursor = parsed.cursor === null ? null : AuditCursorValue.decode(parsed.cursor)

    try {
      const filterFingerprint = await parsed.filters.fingerprint()

      if (
        cursor !== null &&
        (cursor.limit !== parsed.limit || cursor.filterFingerprint !== filterFingerprint)
      ) {
        throw new InvalidAuditCursorError()
      }

      const page = await new AuditSummaryPageAdapter(this.c).execute({
        filters: parsed.filters,
        cursor,
        limit: parsed.limit,
      })

      if (page === null) {
        return { items: [], nextCursor: null, previousCursor: null }
      }

      // 開いたページから来た側には必ず続きがあり、反対の側は読んだ結果で決まる。
      const current = cursor?.target ?? {
        first: page.first,
        last: page.last,
        hasPrevious: cursor?.direction === "next" || (cursor !== null && page.hasMore),
        hasNext: cursor?.direction === "previous" || page.hasMore,
      }

      const cursorToward = (direction: "next" | "previous"): string | null => {
        const origin = cursor !== null && cursor.direction !== direction ? cursor.source : null
        const continues = direction === "next" ? current.hasNext : current.hasPrevious

        if (!continues && (origin === null || cursor?.target === null)) {
          return null
        }

        return AuditCursorValue.create({
          version: 2,
          direction,
          snapshotMaxId: page.snapshotMaxId,
          limit: parsed.limit,
          filterFingerprint,
          sourceFirst: current.first,
          sourceLast: current.last,
          sourceHasPrevious: current.hasPrevious,
          sourceHasNext: current.hasNext,
          targetFirst: origin?.first ?? null,
          targetLast: origin?.last ?? null,
          targetHasPrevious: origin?.hasPrevious ?? null,
          targetHasNext: origin?.hasNext ?? null,
        }).encode()
      }

      return {
        items: page.summaries,
        nextCursor: cursorToward("next"),
        previousCursor: cursorToward("previous"),
      }
    } catch (error) {
      throw this.toFailure(error)
    }
  }

  async findByEventId(eventId: string): Promise<AuditEventDetailValue | null> {
    try {
      return await new AuditDetailAdapter(this.c).execute({ eventId })
    } catch (error) {
      throw this.toFailure(error)
    }
  }

  async export(
    query: Readonly<{ filters: AuditEventFiltersValue }>,
  ): Promise<ReadonlyArray<AuditEventDetailValue>> {
    const parsed = this.parseQuery(exportQuerySchema, query)

    try {
      const details = await new AuditExportAdapter(this.c).execute({ filters: parsed.filters })

      if (new AuditCsvValue({ rows: details }).exceedsLimit) {
        throw new AuditExportTooLargeError()
      }

      return details
    } catch (error) {
      throw this.toFailure(error)
    }
  }

  private prepareInsert(record: CompanyAuditEventValue): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${companyAuditEventAppends}
         (event_id, request_id, actor_account_id, actor_employee_id, action,
          target_type, target_id, outcome, reason_code, authorization_json,
          before_json, after_json, metadata_json, client_ip, client_name, created_at)
       VALUES (${record.eventId}, ${record.requestId}, ${record.actorAccountId}, ${record.actorEmployeeId}, ${record.action}, ${record.targetType}, ${record.targetId}, ${record.outcome}, ${record.reasonCode}, ${record.authorizationJson}, ${record.beforeJson}, ${record.afterJson}, ${record.metadataJson}, ${record.clientIp}, ${record.clientName}, ${record.createdAt})`,
    )
  }

  /** Returns the Company dispatch and its persisted base/context invariant as one batch fragment. */
  private prepareAppend(
    record: CompanyAuditEventValue,
  ): readonly [D1PreparedStatement, D1PreparedStatement] {
    const invariant = toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN
         EXISTS (SELECT 1 FROM ${auditLogs} WHERE event_id = ${record.eventId})
         AND NOT EXISTS (SELECT 1 FROM ${companyAuditEventAppends} WHERE event_id = ${record.eventId})
         AND (
           (${record.actorEmployeeId} IS NULL AND NOT EXISTS (
             SELECT 1
             FROM ${auditEventEmployeeContexts} employee_context
             JOIN ${auditLogs} event ON event.id = employee_context.audit_event_id
             WHERE event.event_id = ${record.eventId}
           ))
           OR EXISTS (
             SELECT 1
             FROM ${auditEventEmployeeContexts} employee_context
             JOIN ${auditLogs} event ON event.id = employee_context.audit_event_id
             WHERE event.event_id = ${record.eventId} AND employee_context.employee_id = ${record.actorEmployeeId}
           )
         )
       THEN 1 ELSE json_extract('', '$') END AS ok`,
    )

    return Object.freeze([this.prepareInsert(record), invariant] as const)
  }

  private parseQuery<T>(schema: z.ZodType<T>, value: unknown): T {
    const parsed = schema.safeParse(value)

    if (!parsed.success) {
      throw new InvalidAuditQueryError(parsed.error)
    }

    return parsed.data
  }

  /** 入力と大きさの理由はそのまま返し、それ以外の失敗は監査を利用できないことにまとめる。 */
  private toFailure(error: unknown): Error {
    return error instanceof CompanyValidationError ||
      error instanceof CompanyPayloadTooLargeError ||
      error instanceof CompanyUnavailableError
      ? error
      : new AuditUnavailableError(error)
  }
}
