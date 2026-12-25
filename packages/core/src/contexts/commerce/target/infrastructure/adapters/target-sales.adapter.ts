import { ReadForecastOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-forecast-opportunities"
import { ReadConfirmedOrderTotals } from "@open-base/core/commerce/order/interface/queries/read-confirmed-order-totals"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { calendarDate } from "@open-base/core/lib/utils"

type Props = Readonly<{
  startsOn: string
  endsOn: string
  timeZone: string
}>

/** 閲覧の監査の一件に並べる受注の数。監査の一件に残せる大きさに収まるように分ける。 */
const DISCLOSED = 1000

/** 暦日を日数だけずらした UTC の0時の時刻。 */
const midnight = (day: string, days: number) => {
  const at = new Date(`${day}T00:00:00.000Z`)

  at.setUTCDate(at.getUTCDate() + days)

  return at.toISOString()
}

/** 見通しの元にする、期間の商談と確定した受注を、件数によらず全て読む。読んだ受注の版は監査に残す。 */
export class TargetSalesAdapter {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const opportunities = await new ReadForecastOpportunities(this.c).execute({
      range: { from: props.startsOn, to: props.endsOn },
    })

    const totals = await new ReadConfirmedOrderTotals(this.c).execute({
      from: midnight(props.startsOn, -1),
      before: midnight(props.endsOn, 2),
      opportunityIds: opportunities.map((item) => item.id),
    })

    for (let offset = 0; offset < totals.orders.length; offset += DISCLOSED) {
      await this.c.var.revisions.access.disclose(
        "order",
        totals.orders
          .slice(offset, offset + DISCLOSED)
          .map((order) => ({ id: order.id, revision: 1 })),
      )
    }

    return {
      opportunities,
      orderedOpportunityIds: totals.orderedOpportunityIds,
      orders: totals.orders.map((order) => ({
        ...order,
        confirmed_on: calendarDate(order.confirmed_at, props.timeZone),
      })),
    }
  }
}
