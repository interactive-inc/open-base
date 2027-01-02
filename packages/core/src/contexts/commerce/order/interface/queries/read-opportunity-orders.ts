import type { Context } from "@open-base/core/lib/database/execution-context"
import { orderCatalogRevisions as orders } from "@open-base/core/database/schema/commerce/order"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { alias } from "drizzle-orm/sqlite-core"

type Props = Readonly<{
  opportunities: readonly {
    id: string
    amount_yen: number | null
    partial_won_yen?: number | undefined
    status: string
  }[]
}>
type Order = Readonly<{
  id: string
  revision: number
  opportunity_id: string
  currency: string
  amount_minor: number
  status: string
}>
const current = alias(orders, "current")

/** 商談の見込みと、取り消していない受注の総額を照合する。相手の通貨を円に読み替えない。 */
export class ReadOpportunityOrders {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const batch = await this.c.env.DB.batch<Order>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.record_id AS id,current.revision,
        json_extract(current.snapshot_json,'$.agreement.opportunity_id') AS opportunity_id,
        json_extract(current.snapshot_json,'$.agreement.currency') AS currency,
        json_extract(current.snapshot_json,'$.agreement.total_minor') AS amount_minor,
        json_extract(current.snapshot_json,'$.status') AS status
        FROM ${orders} current
        WHERE json_extract(current.snapshot_json,'$.agreement.opportunity_id') IN
          (SELECT value FROM json_each(${JSON.stringify(props.opportunities.map((item) => item.id))}))
          AND ${isLatestCatalogRevision({ table: orders }, current)}
        ORDER BY current.record_id`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const rows = batch[0]?.results ?? []

    if (rows.length) {
      await this.c.var.revisions.access.disclose(
        "order",
        rows.map((row) => ({ id: row.id, revision: row.revision })),
      )
    }

    return new Map(
      props.opportunities.map((item) => {
        const linked = rows.filter((row) => row.opportunity_id === item.id)
        const confirmed = linked.filter((row) => row.status === "confirmed")
        const total = confirmed.reduce((sum, row) => sum + row.amount_minor, 0)

        const comparable =
          confirmed.every(
            (row) => row.currency === "JPY" && Number.isSafeInteger(row.amount_minor),
          ) && Number.isSafeInteger(total)

        const difference = comparable && item.amount_yen !== null ? item.amount_yen - total : null

        const status = !comparable
          ? "not_comparable"
          : !linked.length
            ? "no_orders"
            : item.status === "cancelled" && confirmed.length
              ? "review"
              : difference === 0 &&
                  (item.partial_won_yen === undefined || item.partial_won_yen === total)
                ? "matched"
                : "review"

        return [
          item.id,
          {
            status,
            orders: linked,
            ordered_yen: comparable ? total : null,
            difference_yen: difference,
          },
        ]
      }),
    )
  }
}
