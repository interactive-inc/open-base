import { ReadForecastOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-forecast-opportunities"
import { ReadConfirmedOrderTotals } from "@open-base/core/commerce/order/interface/queries/read-confirmed-order-totals"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { calendarDate } from "@open-base/core/lib/utils"

type Props = Readonly<{
  startsOn: string
  endsOn: string
  timeZone: string
}>

/** 暦日を日数だけずらした UTC の0時の時刻。 */
const midnight = (day: string, days: number) => {
  const at = new Date(`${day}T00:00:00.000Z`)

  at.setUTCDate(at.getUTCDate() + days)

  return at.toISOString()
}

/** 見通しの元にする、期間の商談と確定した受注を読む。読んだ受注の版は監査に残す。 */
export class TargetSalesAdapter {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const forecast = await new ReadForecastOpportunities(this.c).execute({
      range: { from: props.startsOn, to: props.endsOn },
      limit: TargetChangeValue.MAX_TARGET_SOURCES,
    })

    const totals = await new ReadConfirmedOrderTotals(this.c).execute({
      from: midnight(props.startsOn, -1),
      before: midnight(props.endsOn, 2),
      opportunityIds: forecast.opportunities.map((item) => item.id),
      limit: TargetChangeValue.MAX_TARGET_SOURCES,
    })

    await this.c.var.revisions.access.disclose(
      "order",
      totals.orders.map((order) => ({ id: order.id, revision: 1 })),
    )

    return {
      opportunities: forecast.opportunities,
      orderedOpportunityIds: totals.orderedOpportunityIds,
      orders: totals.orders.map((order) => ({
        ...order,
        confirmed_on: calendarDate(order.confirmed_at, props.timeZone),
      })),
      /** 読める件数の上限を超えたか。超えたら見通しを出さない。 */
      truncated: forecast.truncated || totals.truncated,
    }
  }
}
