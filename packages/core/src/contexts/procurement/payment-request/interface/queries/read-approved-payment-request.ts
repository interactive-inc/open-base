import { sql } from "drizzle-orm"
import { z } from "zod"
import { paymentRequestRevisions as requests } from "@open-base/core/database/schema/procurement/payment-request"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({ status: z.string(), currency: z.string(), amount_minor: z.number() })

type Props = Readonly<{ paymentRequestId: string }>

/** 今も承認されている支払依頼の、通貨と承認した額。下書き、取り消した依頼、無い依頼は区別せず null にする。 */
export class ReadApprovedPaymentRequest {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT json_extract(snapshot_json, '$.status') AS status,
          json_extract(snapshot_json, '$.currency') AS currency,
          json_extract(snapshot_json, '$.amount_minor') AS amount_minor
        FROM ${requests} WHERE record_id = ${props.paymentRequestId} ORDER BY revision DESC LIMIT 1`,
    ).first()

    const latest = row ? rowSchema.parse(row) : null

    return latest?.status === "approved"
      ? { currency: latest.currency, amount_minor: latest.amount_minor }
      : null
  }
}
