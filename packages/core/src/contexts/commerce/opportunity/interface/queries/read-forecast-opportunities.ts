import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { opportunityCatalogRevisions as opportunities } from "@open-base/core/database/schema/commerce/opportunity/opportunities"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.strictObject({
  id: z.string(),
  revision: z.number().int().positive(),
  stage: z.enum(["lead", "qualified", "negotiating"]),
  expected_close_on: z.iso.date(),
  amount_yen: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
})

/** 見込みに数える商談の最新の版。名称と取引先は返さない。 */
export type ForecastOpportunity = z.infer<typeof rowSchema>

type Props = Readonly<{
  range: Readonly<{ from: string; to: string }>
  limit: number
}>

/**
 * 営業目標の見込みに使う商談。成約予定日が `from` から `to` の日に入り、最新の版が見込み、商談化、交渉中のものを
 * 識別子の順に `limit` 件まで返す。`truncated` は上限を超えたこと。返す文は、読んだ後に商談の版が一つでも足されたら
 * 同じバッチ全体を取り消す。
 */
export class ReadForecastOpportunities {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.record_id AS id, current.revision AS revision,
        json_extract(current.snapshot_json, '$.stage') AS stage,
        json_extract(current.snapshot_json, '$.expected_close_on') AS expected_close_on,
        json_extract(current.snapshot_json, '$.amount_yen') AS amount_yen
      FROM ${opportunities} current
      WHERE current.revision = (
          SELECT max(latest.revision) FROM ${opportunities} latest WHERE latest.record_id = current.record_id
        )
        AND json_extract(current.snapshot_json, '$.stage') IN ('lead', 'qualified', 'negotiating')
        AND json_extract(current.snapshot_json, '$.expected_close_on') >= ${props.range.from}
        AND json_extract(current.snapshot_json, '$.expected_close_on') <= ${props.range.to}
      ORDER BY current.record_id LIMIT ${props.limit + 1}`,
      ),
      toD1Statement(this.c.env.DB, sql`SELECT count(*) AS revisions FROM ${opportunities}`),
    ])
    const rows = batch2[0]
    const count = batch2[1]
    const revisions = z.number().int().nonnegative().parse(count?.results[0]?.revisions)
    const found = (rows?.results ?? []).map((row) => rowSchema.parse(row))
    return {
      opportunities: found.slice(0, props.limit),
      truncated: found.length > props.limit,
      guard: batchGuard(this.c.env.DB, sql`(SELECT count(*) FROM ${opportunities}) = ${revisions}`),
    }
  }
}
