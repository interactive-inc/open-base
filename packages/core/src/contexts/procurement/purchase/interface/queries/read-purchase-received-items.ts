import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { purchaseLines } from "@open-base/core/database/schema/procurement/purchase"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({ item_id: z.string(), received_quantity: z.number() })

type Props = Readonly<{ id: string }>

/** 購買の明細が指す在庫の品目ごとの、不合格を除いて受け取った数量。品目を指さない明細は数えない。 */
export class ReadPurchaseReceivedItems {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT ${purchaseLines.itemId} AS item_id, sum(${purchaseLines.receivedQuantity}) AS received_quantity
        FROM ${purchaseLines}
        WHERE ${purchaseLines.purchaseId} = ${props.id} AND ${purchaseLines.itemId} IS NOT NULL
        GROUP BY ${purchaseLines.itemId}`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}
