import { sql } from "drizzle-orm"
import { z } from "zod"
import { paymentRequestRevisions as requests } from "@open-base/core/database/schema/procurement/payment-request"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  id: z.string(),
  revision: z.number(),
  amount_minor: z.number(),
  due_on: z.string(),
  installments: z.string().nullable(),
  paid_minor: z.number(),
})

const installmentsSchema = z.array(z.object({ due_on: z.string(), amount_minor: z.number() }))

type Props = Readonly<{
  /** 支払の期日の範囲。分割では、どれかの回が入れば返す。両端を含む。 */
  dueFrom: string
  dueThrough: string
  currency: string
  /** 支払依頼ごとの、払った額の合計。この境界は払った事実を持たないので、呼ぶ側が渡す。 */
  paid: ReadonlyMap<string, number>
}>

/**
 * 今も承認されていて、払った額が承認した額に足りない支払依頼の、回ごとの期日と額。一度に払う依頼は一回として返す。読んだ依頼の
 * 識別子と版を監査に残す。
 */
export class ReadUnpaidPaymentRequests {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const batch = await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        sql`WITH paid AS MATERIALIZED (
            SELECT json_extract(value, '$[0]') AS id, json_extract(value, '$[1]') AS paid_minor
            FROM json_each(${JSON.stringify([...props.paid])}))
          SELECT current.record_id AS id, current.revision,
            json_extract(current.snapshot_json, '$.amount_minor') AS amount_minor,
            json_extract(current.snapshot_json, '$.due_on') AS due_on,
            json_extract(current.snapshot_json, '$.installments') AS installments,
            coalesce(paid.paid_minor, 0) AS paid_minor
          FROM ${requests} current LEFT JOIN paid ON paid.id = current.record_id
          WHERE json_extract(current.snapshot_json, '$.status') = 'approved'
            AND json_extract(current.snapshot_json, '$.currency') = ${props.currency}
            AND json_extract(current.snapshot_json, '$.due_on') <= ${props.dueThrough}
            AND coalesce(json_extract(current.snapshot_json, '$.installments[#-1].due_on'), json_extract(current.snapshot_json, '$.due_on')) >= ${props.dueFrom}
            AND current.revision = (SELECT max(revision) FROM ${requests} WHERE record_id = current.record_id)
            AND coalesce(paid.paid_minor, 0) < json_extract(current.snapshot_json, '$.amount_minor')`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const rows = (batch[0]?.results ?? []).map((row) => rowSchema.parse(row))

    await this.c.var.revisions.access.disclose(
      "payment_request",
      rows.map((row) => ({ id: row.id, revision: row.revision })),
    )

    return rows.map((row) => ({
      installments: row.installments
        ? installmentsSchema.parse(JSON.parse(row.installments))
        : [{ due_on: row.due_on, amount_minor: row.amount_minor }],
      paid_minor: row.paid_minor,
    }))
  }
}
