import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { inventoryItemRevisions as items } from "@open-base/core/database/schema/inventory/inventory"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ReadInventoryValuation } from "@open-base/core/inventory/inventory/interface/queries/read-inventory-valuation"

const rowSchema = z.object({ id: z.string(), offering_id: z.string() })

type Props = Readonly<{ offeringIds: readonly string[]; from: string; to: string }>

/**
 * 商品ごとの、期間に出庫した数量と原価（円）。商品の全ての在庫の品目を、品目が選んだ評価の方法で求めて足す。一つでも
 * 評価できない品目があれば、原価は null にして理由を返す。在庫の品目の無い商品は返さない。
 */
export class ReadOfferingIssueCosts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT current.record_id AS id, json_extract(current.snapshot_json, '$.offering.id') AS offering_id
        FROM ${items} current
        WHERE json_extract(current.snapshot_json, '$.offering.id') IN (
            SELECT value FROM json_each(${JSON.stringify(props.offeringIds)}))
          AND current.revision = (SELECT max(revision) FROM ${items} WHERE record_id = current.record_id)
        ORDER BY current.record_id`,
    ).all()

    const readInventoryValuation = new ReadInventoryValuation(this.c)

    const totals = new Map<
      string,
      { quantity: number; amount_yen: number | null; unavailable: string | null }
    >()

    for (const item of rows.results.map((row) => rowSchema.parse(row))) {
      const total = totals.get(item.offering_id) ?? {
        quantity: 0,
        amount_yen: 0,
        unavailable: null,
      }

      const valuation = await readInventoryValuation.execute({
        item_id: item.id,
        as_of: props.to,
        period_starts_on: props.from,
        opening_amount_yen: null,
      })

      totals.set(
        item.offering_id,
        valuation instanceof ApplicationError
          ? { ...total, amount_yen: null, unavailable: valuation.code }
          : {
              ...total,
              quantity: total.quantity + valuation.issued.quantity,
              amount_yen:
                total.amount_yen === null ? null : total.amount_yen + valuation.issued.amount_yen,
            },
      )
    }

    return totals
  }
}
