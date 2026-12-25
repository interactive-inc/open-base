import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { creditLimitRevisions as limits } from "@open-base/core/database/schema/external/credit-limit"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  id: z.string(),
  revision: z.number(),
  currency: z.string(),
  limit_minor: z.number(),
  effective_on: z.string(),
  review_on: z.string().nullable(),
})

type Props = Readonly<{ counterpartyId: string; on: string }>

/**
 * ある日に効いている取引先の限度額を、通貨ごとに一つずつ返す。承認された決定のうち、効く日がその日までで一番新しいものを
 * 選び、同じ日に効く決定が二つあれば後から記録した方にする。決めていない通貨は返さない。見直す日を過ぎても、次の決定まで
 * 効き続ける。売掛や受注の残りは引かない。
 */
export class ReadEffectiveCreditLimits {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await toD1Statement(
      this.c.env.DB,
      sql`SELECT id, revision, currency, limit_minor, effective_on, review_on FROM (
        SELECT record_id AS id, revision,
          json_extract(snapshot_json, '$.currency') AS currency,
          json_extract(snapshot_json, '$.limit_minor') AS limit_minor,
          json_extract(snapshot_json, '$.effective_on') AS effective_on,
          json_extract(snapshot_json, '$.review_on') AS review_on,
          row_number() OVER (
            PARTITION BY json_extract(snapshot_json, '$.currency')
            ORDER BY json_extract(snapshot_json, '$.effective_on') DESC, recorded_at DESC, record_id DESC
          ) AS place
        FROM ${limits}
        WHERE json_extract(snapshot_json, '$.counterparty_id') = ${props.counterpartyId}
          AND json_extract(snapshot_json, '$.status') = 'approved'
          AND json_extract(snapshot_json, '$.effective_on') <= ${props.on}
      ) WHERE place = 1 ORDER BY currency`,
    ).all()

    return result.results.map((row) => rowSchema.parse(row))
  }
}
