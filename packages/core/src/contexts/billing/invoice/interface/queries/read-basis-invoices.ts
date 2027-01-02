import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { invoiceRevisions as revisions } from "@open-base/core/database/schema/billing/invoice"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  basis_type: z.enum(["project", "order"]),
  basis_id: z.string(),
  line_number: z.number().nullable(),
  price_basis: z.enum(["exclusive", "inclusive"]),
  amount_minor: z.number(),
  /** 返還の請求書の明細の合計。どの明細を返したかを特定できない返還があれば null。 */
  returned_minor: z.number().nullable(),
})

type Props = Readonly<{
  /** 案件の請求の予定から交付した請求書。 */
  planned: readonly Readonly<{ project_id: string; invoice_id: string }>[]
  orderIds: readonly string[]
}>

/**
 * 交付して取り消していない請求書の明細の額（円）。受注の明細を指す行は受注ごと、案件の請求の予定から交付した請求書は
 * 案件ごとに返す。返還の請求書は元の請求書の行を指さないので、元の請求書が一行か、案件のものである時だけ額を返す。
 */
export class ReadBasisInvoices {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const total = (snapshot: ReturnType<typeof sql>) =>
      sql`(SELECT sum(json_extract(item.value, '$.amount_minor')) FROM json_each(${snapshot}, '$.lines') item)`

    const rows = await toD1Statement(
      this.c.env.DB,
      sql`WITH planned AS (
          SELECT json_extract(value, '$.project_id') AS project_id,
            json_extract(value, '$.invoice_id') AS invoice_id
          FROM json_each(${JSON.stringify(props.planned)})
        ), billed AS (
          SELECT 'project' AS basis_type, planned.project_id AS basis_id, NULL AS line_number,
            current.record_id, json_extract(current.snapshot_json, '$.price_basis') AS price_basis,
            ${total(sql`current.snapshot_json`)} AS amount_minor, 1 AS whole
          FROM planned JOIN ${revisions} current ON current.record_id = planned.invoice_id
          WHERE json_extract(current.snapshot_json, '$.status') = 'issued'
            AND current.revision = (SELECT max(revision) FROM ${revisions} WHERE record_id = current.record_id)
          UNION ALL
          SELECT 'order', json_extract(current.snapshot_json, '$.basis.order_id'),
            json_extract(line.value, '$.order_line'), current.record_id,
            json_extract(current.snapshot_json, '$.price_basis'),
            json_extract(line.value, '$.amount_minor'),
            json_array_length(current.snapshot_json, '$.lines') = 1
          FROM ${revisions} current, json_each(current.snapshot_json, '$.lines') line
          WHERE json_extract(current.snapshot_json, '$.basis.order_id') IN (
              SELECT value FROM json_each(${JSON.stringify(props.orderIds)}))
            AND json_extract(line.value, '$.order_line') IS NOT NULL
            AND json_extract(current.snapshot_json, '$.status') = 'issued'
            AND current.revision = (SELECT max(revision) FROM ${revisions} WHERE record_id = current.record_id)
        ), refunds AS (
          SELECT json_extract(refund.snapshot_json, '$.original.invoice_id') AS invoice_id,
            json_extract(refund.snapshot_json, '$.price_basis') AS price_basis,
            ${total(sql`refund.snapshot_json`)} AS amount_minor
          FROM ${revisions} refund
          WHERE json_extract(refund.snapshot_json, '$.original.invoice_id') IN (SELECT record_id FROM billed)
            AND json_extract(refund.snapshot_json, '$.kind') = 'return'
            AND json_extract(refund.snapshot_json, '$.status') = 'issued'
            AND refund.revision = (SELECT max(revision) FROM ${revisions} WHERE record_id = refund.record_id)
        )
        SELECT billed.basis_type, billed.basis_id, billed.line_number, billed.price_basis, billed.amount_minor,
          CASE WHEN count(refunds.invoice_id) = 0 THEN 0
            WHEN billed.whole AND min(refunds.price_basis = billed.price_basis) THEN sum(refunds.amount_minor)
          END AS returned_minor
        FROM billed LEFT JOIN refunds ON refunds.invoice_id = billed.record_id
        GROUP BY billed.record_id, billed.basis_type, billed.basis_id, billed.line_number
        ORDER BY billed.record_id, billed.line_number`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}
