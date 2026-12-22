import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { orderCatalogRevisions as orders } from "@open-base/core/database/schema/commerce/order/orders"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.strictObject({
  id: z.string(),
  opportunity_id: z.string(),
  currency: z.string(),
  total_minor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  confirmed_at: z.iso.datetime(),
})

/** 確定して取り消していない受注の合意した総額。明細と取引先は返さない。版は常に1。 */
export type ConfirmedOrderTotal = z.infer<typeof rowSchema>

const confirmed = sql`first.revision = 1 AND json_extract(first.snapshot_json, '$.status') = 'confirmed'
  AND NOT EXISTS (SELECT 1 FROM ${orders} later WHERE later.record_id = first.record_id AND later.revision > 1)`

/**
 * 営業目標の実績に使う受注。確定した時刻が `from` 以上 `before` 未満で、取り消していない受注を識別子の順に `limit`
 * 件まで返す。`orderedOpportunityIds` は、指定の商談のうち確定して取り消していない受注を持つもの。`truncated` は
 * 上限を超えたこと。返す文は、読んだ後に受注の版が一つでも足されたら同じバッチ全体を取り消す。
 */
export class ReadConfirmedOrderTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(
    input: Readonly<{
      from: string
      before: string
      opportunityIds: readonly string[]
      limit: number
    }>,
  ) {
    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT first.record_id AS id,
        json_extract(first.snapshot_json, '$.agreement.opportunity_id') AS opportunity_id,
        json_extract(first.snapshot_json, '$.agreement.currency') AS currency,
        json_extract(first.snapshot_json, '$.agreement.total_minor') AS total_minor,
        first.recorded_at AS confirmed_at
      FROM ${orders} first
      WHERE ${confirmed} AND first.recorded_at >= ${input.from} AND first.recorded_at < ${input.before}
      ORDER BY first.record_id LIMIT ${input.limit + 1}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT DISTINCT json_extract(first.snapshot_json, '$.agreement.opportunity_id') AS opportunity_id
      FROM ${orders} first
      WHERE ${confirmed} AND json_extract(first.snapshot_json, '$.agreement.opportunity_id') IN (
        SELECT value FROM json_each(${JSON.stringify(input.opportunityIds)})
      )`,
      ),
      toD1Statement(this.c.env.DB, sql`SELECT count(*) AS revisions FROM ${orders}`),
    ])
    const rows = batch2[0]
    const ordered = batch2[1]
    const count = batch2[2]
    const revisions = z.number().int().nonnegative().parse(count?.results[0]?.revisions)
    const found = (rows?.results ?? []).map((row) => rowSchema.parse(row))
    return {
      orders: found.slice(0, input.limit),
      truncated: found.length > input.limit,
      orderedOpportunityIds: new Set(
        (ordered?.results ?? []).map((row) => z.string().parse(row.opportunity_id)),
      ),
      guard: batchGuard(this.c.env.DB, sql`(SELECT count(*) FROM ${orders}) = ${revisions}`),
    }
  }
}
