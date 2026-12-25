import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql } from "drizzle-orm"
import { z } from "zod"
import { revenueScheduleRevisions as schedules } from "@open-base/core/database/schema/accounting/revenue"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { UnprocessableError } from "@open-base/core/lib/errors"

const totalSchema = z.object({
  month: z.string(),
  currency: z.string(),
  price_basis: z.enum(["exclusive", "inclusive"]),
  planned_minor: z.number(),
  recorded_minor: z.number(),
})

const countedSchema = z.object({ id: z.string(), revision: z.number() })

/** 閲覧の監査の一件に並べる記録の数。監査の一件に残せる大きさに収まるように分ける。 */
const DISCLOSED = 1000

type Props = Readonly<{
  /** 月の範囲。両端を含む。 */
  from: string
  to: string
  /** 渡せば、その取引先への売上だけを数える。 */
  counterpartyId?: string | undefined
}>

/**
 * 月ごとの売上を、通貨と、税抜か税込かに分けて合計し、まだ計上していない予定（`planned_minor`）と計上済み（`recorded_minor`）を別に
 * 返す。計上ごとに最新の版だけを数える。どの記録を数えたかは返さず、識別子と版を監査に残す。安全な整数に収まらない合計は、
 * 丸めた額を出さないように断る。
 */
export class ReadRevenueTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const month = sql`json_extract(line.value, '$.month')`
    const amount = sql`json_extract(line.value, '$.amount_minor')`
    const status = sql`json_extract(line.value, '$.status')`
    const inRange = sql`${month} BETWEEN ${props.from} AND ${props.to}`

    const latest = and(
      sql`current.revision = (SELECT max(head.revision) FROM ${schedules} head WHERE head.record_id = current.record_id)`,
      props.counterpartyId === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.counterparty.id') = ${props.counterpartyId}`,
    )

    const batch = await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT ${month} AS month, json_extract(current.snapshot_json, '$.currency') AS currency,
            json_extract(current.snapshot_json, '$.price_basis') AS price_basis,
            sum(CASE ${status} WHEN 'planned' THEN ${amount} ELSE 0 END) AS planned_minor,
            sum(CASE ${status} WHEN 'recorded' THEN ${amount} ELSE 0 END) AS recorded_minor
          FROM ${schedules} current, json_each(current.snapshot_json, '$.lines') line
          WHERE ${latest} AND ${inRange}
          GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.record_id AS id, current.revision AS revision FROM ${schedules} current
          WHERE ${latest} AND EXISTS (
            SELECT 1 FROM json_each(current.snapshot_json, '$.lines') line WHERE ${inRange})`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const totals = (batch[0]?.results ?? []).map((row) => totalSchema.parse(row))
    const counted = (batch[1]?.results ?? []).map((row) => countedSchema.parse(row))

    if (
      !totals.every(
        (row) =>
          Number.isSafeInteger(row.planned_minor) && Number.isSafeInteger(row.recorded_minor),
      )
    ) {
      return new UnprocessableError("revenue_amount_out_of_range")
    }

    for (let offset = 0; offset < counted.length; offset += DISCLOSED) {
      await this.c.var.revisions.access.disclose(
        "revenue_schedule",
        counted.slice(offset, offset + DISCLOSED),
      )
    }

    return totals
  }
}
