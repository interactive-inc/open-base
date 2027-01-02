import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { revenueScheduleRevisions as schedules } from "@open-base/core/database/schema/accounting/revenue"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  basis_type: z.enum(["project", "order"]),
  basis_id: z.string(),
  line_number: z.number().nullable(),
  currency: z.string(),
  price_basis: z.enum(["exclusive", "inclusive"]),
  total_minor: z.number(),
  recorded_minor: z.number(),
})

type Props = Readonly<{ projectIds: readonly string[]; orderIds: readonly string[] }>

/** 案件か受注の明細を元にした売上の計上の、最新の版の予定と計上済みの額。契約を元にした計上は、案件をたどれないので返さない。 */
export class ReadBasisRevenues {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT json_extract(current.snapshot_json, '$.basis.type') AS basis_type,
          json_extract(current.snapshot_json, '$.basis.id') AS basis_id,
          json_extract(current.snapshot_json, '$.basis.line_number') AS line_number,
          json_extract(current.snapshot_json, '$.currency') AS currency,
          json_extract(current.snapshot_json, '$.price_basis') AS price_basis,
          json_extract(current.snapshot_json, '$.total_minor') AS total_minor,
          (SELECT coalesce(sum(json_extract(line.value, '$.amount_minor')), 0)
            FROM json_each(current.snapshot_json, '$.lines') line
            WHERE json_extract(line.value, '$.status') = 'recorded') AS recorded_minor
        FROM ${schedules} current
        WHERE json_extract(current.snapshot_json, '$.basis.id') IN (
            SELECT value FROM json_each(${JSON.stringify([...props.projectIds, ...props.orderIds])}))
          AND json_extract(current.snapshot_json, '$.basis.type') IN ('project', 'order')
          AND current.revision = (SELECT max(revision) FROM ${schedules} WHERE record_id = current.record_id)`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}
