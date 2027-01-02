import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadOfferingNames } from "@open-base/core/catalog/offering/interface/queries/read-offering-names"
import { ReadOfferingIssueCosts } from "@open-base/core/inventory/inventory/interface/queries/read-offering-issue-costs"
import { ReadOfferingOrderTotals } from "@open-base/core/sales/order/interface/queries/read-offering-order-totals"
import { OfferingProfitService } from "@open-base/core/profitability/profitability/domain/services/offering-profit.service"

type Props = Readonly<{
  id?: string | undefined
  /** 期間の最初の日と最後の日。両端を含む。 */
  from: string
  to: string
  /** 期間の最初の瞬間と、終わった瞬間。受注の記録の時刻と比べる。 */
  startsAt: string
  endsAt: string
  offset: number
  limit: number
}>

/** 商品の粗利を、識別子の順に返す。読んだ商品の識別子と版を監査に残す。 */
export class ReadOfferingProfits {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const offerings = await new ReadOfferingNames(this.c).execute(props)
    const offeringIds = offerings.map((offering) => offering.id)

    const orders = await new ReadOfferingOrderTotals(this.c).execute({
      offeringIds,
      from: props.startsAt,
      until: props.endsAt,
    })

    const issues = await new ReadOfferingIssueCosts(this.c).execute({
      offeringIds,
      from: props.from,
      to: props.to,
    })

    await this.c.var.revisions.access.disclose(
      "offering_profit",
      offerings.map((offering) => ({ id: offering.id, revision: offering.revision })),
    )

    return offerings.map((offering) => ({
      offering_id: offering.id,
      name: offering.name,
      currency: "JPY" as const,
      ...new OfferingProfitService().calculate({
        orders: orders.filter((total) => total.offering_id === offering.id),
        issues: issues.get(offering.id) ?? null,
      }),
    }))
  }
}
