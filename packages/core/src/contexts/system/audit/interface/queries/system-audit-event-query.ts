import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditDisclosureValue } from "@open-base/core/system/audit/domain/values/system-audit-disclosure.value"
import { SystemAuditPageBoundaryValue } from "@open-base/core/system/audit/domain/values/system-audit-page-boundary.value"
import { SystemAuditDisclosureSqlAdapter } from "@open-base/core/system/audit/infrastructure/adapters/system-audit-disclosure-sql.adapter"
import { systemAuditEvents } from "@open-base/core/database/schema/system/audit/audit"
import { and, sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"

/** 開示条件を適用した読取結果。変更不能な監査事実そのものとは区別する。 */
const disclosedEventSchema = z
  .strictObject({
    eventId: z.string().min(1).max(256),
    actorAccountId: z.string().nullable(),
    action: z.string().min(1).max(200),
    targetType: z.string().min(1).max(100),
    targetId: z.string().nullable(),
    outcome: z.enum(["succeeded", "denied", "failed"]),
    reasonCode: z.string().nullable(),
    authorizationJson: z.string().nullable(),
    beforeJson: z.string().nullable(),
    afterJson: z.string().nullable(),
    metadataJson: z.string().nullable(),
    occurredAtEpochMilliseconds: z
      .number()
      .int()
      .refine((value) => Number.isFinite(new Date(value).getTime())),
    redactedFields: z.array(z.enum(SystemAuditDisclosureValue.unrestricted().fields)).readonly(),
  })
  .readonly()

type DisclosedEvent = z.output<typeof disclosedEventSchema>

/** 読む資格を確かめた結果。文は一覧と同じバッチで先に検査し直す。 */
type Disclosure = Readonly<{
  value: SystemAuditDisclosureValue
  assertions: ReadonlyArray<D1PreparedStatement>
}>

type SystemAuditEventPage = Readonly<{
  events: ReadonlyArray<DisclosedEvent>
  total: number
  /** 続きのページに渡す境界。条件に合う行が無ければ null。 */
  boundary: SystemAuditPageBoundaryValue | null
}>
type ListQuery = Readonly<{
  action: string | null
  actorAccountId: string | null
  outcome: SystemAuditEventValue["outcome"] | null
  targetType: string | null
  targetId: string | null
  occurredFrom: Date | null
  occurredTo: Date | null
  limit: number
  offset: number
  /** 渡すと、並び順でこの境界より後の行を返さず件数にも含めない。 */
  boundary: SystemAuditPageBoundaryValue | null
}>

/**
 * 開示条件を射影・検索・件数に適用し、同じtransactionで資格と設定版を再検査する。
 * 境界を渡さない取得は、同じ条件で最も新しい行を続きのページ用の境界として返す。
 */
export class SystemAuditEventQuery {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async list(
    query: ListQuery,
    disclosure: Disclosure,
    additionalCondition?: SQL,
  ): Promise<SystemAuditEventPage | Error> {
    if (
      !Number.isSafeInteger(query.limit) ||
      query.limit < 1 ||
      query.limit > 10000 ||
      !Number.isSafeInteger(query.offset) ||
      query.offset < 0
    ) {
      return new Error("invalid audit pagination")
    }

    const fields = new SystemAuditDisclosureSqlAdapter(this.c).forDisclosure(disclosure)
    const conditions = [fields.condition(), additionalCondition]

    if (query.action !== null) {
      conditions.push(sql`action = ${query.action}`)
    }

    if (query.actorAccountId !== null) {
      conditions.push(sql`${fields.field("actor_account_id")} = ${query.actorAccountId}`)
    }

    if (query.outcome !== null) {
      conditions.push(sql`outcome = ${query.outcome}`)
    }

    if (query.targetType !== null) {
      conditions.push(sql`target_type = ${query.targetType}`)
    }

    if (query.targetId !== null) {
      conditions.push(sql`${fields.field("target_id")} = ${query.targetId}`)
    }

    if (query.occurredFrom !== null) {
      conditions.push(sql`occurred_at >= ${query.occurredFrom.getTime()}`)
    }

    if (query.occurredTo !== null) {
      conditions.push(sql`occurred_at < ${query.occurredTo.getTime()}`)
    }

    if (query.boundary !== null) {
      conditions.push(
        sql`(occurred_at < ${query.boundary.occurredAtEpochMilliseconds} OR (occurred_at = ${query.boundary.occurredAtEpochMilliseconds} AND event_id <= ${query.boundary.eventId}))`,
      )
    }

    return this.read(and(...conditions), query.limit, query.offset, disclosure, query.boundary)
  }

  async findById(eventId: string, disclosure: Disclosure): Promise<DisclosedEvent | null | Error> {
    const fields = new SystemAuditDisclosureSqlAdapter(this.c).forDisclosure(disclosure)

    const page = await this.read(
      and(fields.condition(), sql`event_id = ${eventId}`),
      1,
      0,
      disclosure,
      null,
    )

    return page instanceof Error ? page : (page.events.at(0) ?? null)
  }

  private async read(
    condition: SQL | undefined,
    limit: number,
    offset: number,
    disclosure: Disclosure,
    boundary: SystemAuditPageBoundaryValue | null,
  ): Promise<SystemAuditEventPage | Error> {
    try {
      const readsNewest = boundary === null && offset > 0
      const database = this.c.var.database
      const fields = new SystemAuditDisclosureSqlAdapter(this.c).forDisclosure(disclosure)

      const select = database
        .select({ snapshot: fields.projection() })
        .from(systemAuditEvents)
        .where(condition)
        .orderBy(sql`occurred_at DESC`, sql`event_id DESC`)
        .limit(limit)
        .offset(offset)

      const count = database
        .select({ total: sql<number>`count(*)`.as("total") })
        .from(systemAuditEvents)
        .where(condition)

      const newest = database
        .select({
          occurredAt: sql<number>`occurred_at`.as("occurred_at"),
          eventId: sql<string>`event_id`.as("event_id"),
        })
        .from(systemAuditEvents)
        .where(condition)
        .orderBy(sql`occurred_at DESC`, sql`event_id DESC`)
        .limit(1)

      const results = await this.c.env.DB.batch<{
        snapshot_json?: string
        total?: number
        occurred_at?: number
        event_id?: string
      }>([
        ...disclosure.assertions,
        toD1Statement(this.c.env.DB, select),
        toD1Statement(this.c.env.DB, count),
        // 先頭から読むときは1行目が最新行なので、続きの位置から境界なしで読むときだけ最新行を別に読む。
        ...(readsNewest ? [toD1Statement(this.c.env.DB, newest)] : []),
      ])

      const base = disclosure.assertions.length

      if (
        results.length !== base + (readsNewest ? 3 : 2) ||
        results.some((result) => !result.success)
      ) {
        return new Error("System audit query did not succeed")
      }

      const events: DisclosedEvent[] = []

      for (const row of results.at(base)?.results ?? []) {
        if (typeof row.snapshot_json !== "string") {
          return new Error("System audit row is invalid")
        }

        const parsed = disclosedEventSchema.safeParse(JSON.parse(row.snapshot_json))

        if (!parsed.success) {
          return new Error("System audit row is invalid", { cause: parsed.error })
        }

        events.push(parsed.data)
      }

      const total = results.at(base + 1)?.results.at(0)?.total

      if (typeof total !== "number" || !Number.isSafeInteger(total) || total < 0) {
        return new Error("System audit total is invalid")
      }

      const effectiveBoundary =
        boundary ??
        this.toBoundary(readsNewest ? results.at(base + 2)?.results.at(0) : events.at(0))

      if (effectiveBoundary instanceof Error) {
        return effectiveBoundary
      }

      return Object.freeze({ events: Object.freeze(events), total, boundary: effectiveBoundary })
    } catch (cause) {
      return new Error("System audit query failed", { cause })
    }
  }

  private toBoundary(
    row: Readonly<{ occurred_at?: number; event_id?: string }> | DisclosedEvent | undefined,
  ): SystemAuditPageBoundaryValue | null | Error {
    if (row === undefined) {
      return null
    }

    if ("eventId" in row) {
      return SystemAuditPageBoundaryValue.from({
        occurredAtEpochMilliseconds: row.occurredAtEpochMilliseconds,
        eventId: row.eventId,
      })
    }

    if (typeof row.occurred_at !== "number" || typeof row.event_id !== "string") {
      return new Error("System audit boundary row is invalid")
    }

    return SystemAuditPageBoundaryValue.from({
      occurredAtEpochMilliseconds: row.occurred_at,
      eventId: row.event_id,
    })
  }
}
