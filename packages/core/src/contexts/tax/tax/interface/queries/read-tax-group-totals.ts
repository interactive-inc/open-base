import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnprocessableError } from "@open-base/core/lib/errors"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod"

/** 正本で一度丸めた税額だけを合計する。入力の各行は区分の名前、税額の組と、返還・取消の符号を持つ。 */
export class ReadTaxGroupTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  statement(parts: SQL) {
    return toD1Statement(
      this.c.env.DB,
      sql`WITH tax_parts AS (${parts})
      SELECT side, json_extract(part, '$.kind') AS kind, json_extract(part, '$.reduced') AS reduced,
        json_extract(part, '$.rate_percent') AS rate_percent,
        CAST(sum(sign * json_extract(part, '$.consideration_minor')) AS TEXT) AS consideration,
        CAST(sum(sign * json_extract(part, '$.tax_minor')) AS TEXT) AS tax,
        CAST(sum(sign * json_extract(part, '$.total_minor')) AS TEXT) AS total
        FROM tax_parts GROUP BY side, kind, reduced, rate_percent ORDER BY side, kind, reduced, rate_percent`,
    )
  }

  totals(totals: readonly unknown[]) {
    const result = []

    const schema = z.object({
      side: z.enum(["debit", "credit", "sales"]),
      kind: z.string(),
      reduced: z.union([z.literal(0), z.literal(1)]),
      rate_percent: z.number().nullable(),
      consideration: z.string(),
      tax: z.string(),
      total: z.string(),
    })

    for (const row of totals) {
      const record = schema.parse(row)
      const consideration = Number(BigInt(record.consideration))
      const tax = Number(BigInt(record.tax))
      const total = Number(BigInt(record.total))

      if (
        !Number.isSafeInteger(consideration) ||
        !Number.isSafeInteger(tax) ||
        !Number.isSafeInteger(total)
      ) {
        return new UnprocessableError("tax_amount_out_of_range")
      }

      result.push({
        side: record.side,
        kind: record.kind,
        reduced: record.reduced === 1,
        rate_percent: record.rate_percent,
        consideration_minor: consideration,
        tax_minor: tax,
        total_minor: total,
      })
    }

    return result
  }
}
