import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { InvalidAuditCursorError } from "@open-base/core/company/audit/domain/errors"
import type { AuditCursorValue } from "@open-base/core/company/audit/domain/values/audit-cursor.value"
import type { AuditEventFiltersValue } from "@open-base/core/company/audit/domain/values/audit-event-filters.value"
import { AuditEventSummaryValue } from "@open-base/core/company/audit/domain/values/audit-event-summary.value"
import type { AuditTextLayoutValue } from "@open-base/core/company/audit/domain/values/audit-text-layout.value"
import { AuditEventSourceAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit-event-source.adapter"
import { AuditTextAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit-text.adapter"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { type SQL, sql } from "drizzle-orm"
import { z } from "zod"

/** 一ページの本文に使う大きさの上限。これを超える分は次のページへ送る。 */
const PAGE_WIRE_BUDGET_BYTES = 4 * 1024 * 1024

const TEXT_COLUMNS = [
  "event_id",
  "request_id",
  "action",
  "target_type",
  "target_id",
  "outcome",
  "reason_code",
  "client_name",
]

const snapshotSchema = z.looseObject({ snapshot_max_id: z.number().int().safe() })

const rowSchema = z.strictObject({
  id: z.number().int().safe(),
  event_id: z.string(),
  request_id: z.string(),
  actor_account_id: z
    .custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value))
    .nullable(),
  actor_employee_id: z
    .string()
    .regex(/^\S{1,128}$/)
    .transform((value) => WorkforceIdValue.restore("employee", value))
    .nullable(),
  action: z.string(),
  target_type: z.string().nullable(),
  target_id: z.string().nullable(),
  outcome: z.enum(["succeeded", "denied", "failed"]),
  reason_code: z.string().nullable(),
  client_name: z.enum(["web", "cli", "api", "system"]),
  created_at: z.number().int().safe(),
})

type Props = Readonly<{
  filters: AuditEventFiltersValue
  cursor: AuditCursorValue | null
  limit: number
}>

type Page = Readonly<{
  summaries: ReadonlyArray<AuditEventSummaryValue>
  first: AuditCursorValue["sourceFirst"]
  last: AuditCursorValue["sourceLast"]
  /** 読んだ向きの先に、まだ続きがあるか。 */
  hasMore: boolean
  snapshotMaxId: number
}>

/** 監査の一覧の一ページを、最初に開いた時点までの記録から新しい順に読む。 */
export class AuditSummaryPageAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Page | null> {
    // 戻る先の範囲が決まっているページは、同じ行を読み直す。
    const target = props.cursor?.target ?? null
    const ascending = target === null && props.cursor?.direction === "previous"
    const text = new AuditTextAdapter(this.c)

    const loaded = await toD1Statement(
      this.c.env.DB,
      this.layoutStatement(props, text, ascending),
    ).all()

    if (!loaded.success) {
      throw new Error("audit summary layout query did not succeed")
    }

    const layouts = loaded.results.map((row) => text.toLayout(row, TEXT_COLUMNS))
    const snapshotIds = loaded.results.map((row) => snapshotSchema.parse(row).snapshot_max_id)
    const snapshotMaxId = props.cursor?.snapshotMaxId ?? snapshotIds[0]

    if (layouts.length === 0 || snapshotMaxId === undefined) {
      return null
    }

    if (snapshotIds.some((snapshotId) => snapshotId !== snapshotMaxId)) {
      throw new Error("audit snapshot changed during read")
    }

    const admitted = this.withinBudget(layouts, props.limit)

    if (target !== null && !this.isWholeRange(target, layouts, admitted.length)) {
      throw new InvalidAuditCursorError()
    }

    const rows = await text.load({ layouts: admitted, columns: TEXT_COLUMNS, ascending })
    const summaries = rows.map((row) => this.toSummary(row))
    const newestFirst = ascending ? admitted.toReversed() : admitted
    const first = newestFirst.at(0)
    const last = newestFirst.at(-1)

    if (first === undefined || last === undefined) {
      return null
    }

    return {
      summaries: ascending ? summaries.toReversed() : summaries,
      first: [first.createdAt, first.id],
      last: [last.createdAt, last.id],
      hasMore: target === null && layouts.length > admitted.length,
      snapshotMaxId,
    }
  }

  private layoutStatement(props: Props, text: AuditTextAdapter, ascending: boolean): SQL {
    const source = new AuditEventSourceAdapter(this.c)
    const order = ascending ? sql`ASC` : sql`DESC`

    const snapshotMaxId =
      props.cursor === null
        ? sql`(SELECT MAX(rowid) FROM company_audit_events)`
        : sql`${props.cursor.snapshotMaxId}`

    const conditions = [...source.conditions(props.filters), ...this.pageConditions(props, source)]

    return sql`SELECT ${text.layoutColumns(TEXT_COLUMNS)}, ${snapshotMaxId} AS snapshot_max_id
          FROM ${source.table} ${source.where(conditions)}
          ORDER BY created_at ${order}, id ${order} LIMIT ${props.limit + 1}`
  }

  private pageConditions(props: Props, source: AuditEventSourceAdapter): ReadonlyArray<SQL> {
    if (props.cursor === null) {
      return []
    }

    const withinSnapshot = sql`id <= ${props.cursor.snapshotMaxId}`

    if (props.cursor.target !== null) {
      return [
        withinSnapshot,
        sql`(created_at < ${props.cursor.target.first[0]} OR (created_at = ${props.cursor.target.first[0]} AND id <= ${props.cursor.target.first[1]}))`,
        sql`(created_at > ${props.cursor.target.last[0]} OR (created_at = ${props.cursor.target.last[0]} AND id >= ${props.cursor.target.last[1]}))`,
      ]
    }

    const boundary =
      props.cursor.direction === "next" ? props.cursor.sourceLast : props.cursor.sourceFirst

    return [
      withinSnapshot,
      source.beyond({
        direction: props.cursor.direction,
        createdAt: boundary[0],
        id: boundary[1],
      }),
    ]
  }

  private withinBudget(
    layouts: ReadonlyArray<AuditTextLayoutValue>,
    limit: number,
  ): ReadonlyArray<AuditTextLayoutValue> {
    const admitted: AuditTextLayoutValue[] = []
    // 配列の括弧と、要素の間の区切りも応答の大きさに数える。
    let pageBytes = 2

    for (const layout of layouts) {
      const separatorBytes = admitted.length === 0 ? 0 : 1

      if (
        admitted.length >= limit ||
        pageBytes + separatorBytes + layout.wireBytes > PAGE_WIRE_BUDGET_BYTES
      ) {
        break
      }

      admitted.push(layout)
      pageBytes += separatorBytes + layout.wireBytes
    }

    if (admitted.length === 0) {
      throw new Error("audit summary row exceeds the response budget")
    }

    return admitted
  }

  /** 前に見たページと両端が同じで、全件を一度に返せるか。 */
  private isWholeRange(
    target: NonNullable<AuditCursorValue["target"]>,
    layouts: ReadonlyArray<AuditTextLayoutValue>,
    admittedCount: number,
  ): boolean {
    const first = layouts.at(0)
    const last = layouts.at(-1)

    return (
      admittedCount === layouts.length &&
      first?.createdAt === target.first[0] &&
      first.id === target.first[1] &&
      last?.createdAt === target.last[0] &&
      last.id === target.last[1]
    )
  }

  private toSummary(row: Readonly<Record<string, unknown>>): AuditEventSummaryValue {
    const parsed = rowSchema.parse(row)

    return new AuditEventSummaryValue({
      eventId: parsed.event_id,
      requestId: parsed.request_id,
      actorAccountId: parsed.actor_account_id,
      actorEmployeeId: parsed.actor_employee_id,
      action: parsed.action,
      targetType: parsed.target_type,
      targetId: parsed.target_id,
      outcome: parsed.outcome,
      reasonCode: parsed.reason_code,
      clientName: parsed.client_name,
      createdAt: parsed.created_at,
    })
  }
}
