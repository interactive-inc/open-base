type Rate = Readonly<{ project_id: string | null; hourly_yen: number; effective_on: string }>

type Props = Readonly<{
  project: Readonly<{ id: string; quantity: number | null }>
  /** 引き受けた受注の明細。受注から作っていない案件と、取り消した受注では null。 */
  orderLine: Readonly<{ currency: string; quantity: number; amount_minor: number }> | null
  /** 案件か、引き受けた明細を元にした売上の計上。 */
  revenues: readonly Readonly<{
    basis_type: "project" | "order"
    currency: string
    price_basis: "exclusive" | "inclusive"
    total_minor: number
    recorded_minor: number
  }>[]
  purchases: readonly Readonly<{
    currency: string
    requested_minor: number
    ordered_minor: number
    accepted_minor: number
  }>[]
  expenses: Readonly<{ approved_minor: number; draft_minor: number }> | null
  efforts: readonly Readonly<{ worked_on: string; minutes: number }>[]
  rates: readonly Rate[]
}>

/**
 * 案件の採算（円）。見込みの利益は、受注した額（無ければ売上の計上の総額）から、発注した購買、承認した経費、これまでの工数の
 * 原価を引く。実績の利益は、計上済みの売上から、検収した購買、承認した経費、工数の原価を引く。共通費は配らない。足りない
 * 事実があれば、利益を推測せずに null にして理由を返す。
 */
export class ProjectProfitService {
  calculate(props: Props) {
    const revenue = this.revenue(props)
    const purchases = props.purchases.filter((total) => total.currency === "JPY")
    const requested = this.total(purchases.map((total) => total.requested_minor))
    const ordered = this.total(purchases.map((total) => total.ordered_minor))
    const accepted = this.total(purchases.map((total) => total.accepted_minor))
    const expenses = props.expenses?.approved_minor ?? 0
    const labor = this.labor(props)
    const expected = revenue.contracted_minor ?? revenue.scheduled_minor

    const missing = [
      ...(labor.amount_minor === null ? ["labor_rate_missing"] : []),
      ...([
        props.orderLine?.currency,
        ...props.revenues.map((item) => item.currency),
        ...props.purchases.map((item) => item.currency),
      ].some((currency) => currency !== undefined && currency !== "JPY")
        ? ["foreign_currency"]
        : []),
    ]

    const profit = (income: number | null, spent: number) =>
      income === null || labor.amount_minor === null || missing.length > 0
        ? null
        : this.total([income, -spent, -expenses, -labor.amount_minor])

    return {
      revenue,
      costs: {
        purchases: { requested_minor: requested, ordered_minor: ordered, accepted_minor: accepted },
        expenses: { approved_minor: expenses, draft_minor: props.expenses?.draft_minor ?? 0 },
        labor,
      },
      forecast_profit_minor: profit(expected, ordered),
      actual_profit_minor: profit(revenue.recorded_minor, accepted),
      unavailable: [...missing, ...(expected === null ? ["revenue_missing"] : [])],
      // 経費は税込なので、税抜の売上から引くと消費税の分だけ利益が小さく見える。
      mixes_price_basis:
        props.revenues.some((item) => item.price_basis === "exclusive") && expenses > 0,
    }
  }

  /** 明細の一部だけを引き受けた案件には、受注と、明細を元にした計上の額を数量の比で分け、円未満を切り捨てる。 */
  private revenue(props: Props) {
    const line = props.orderLine
    const part = props.project.quantity

    const share = (amount: number) =>
      line === null || part === null || part === line.quantity
        ? amount
        : Number((BigInt(amount) * BigInt(part)) / BigInt(line.quantity))

    const own = props.revenues.filter((item) => item.currency === "JPY")

    const sum = (pick: (item: Props["revenues"][number]) => number) =>
      own.length === 0
        ? null
        : this.total(
            own.map((item) => (item.basis_type === "order" ? share(pick(item)) : pick(item))),
          )

    return {
      contracted_minor: line?.currency === "JPY" ? share(line.amount_minor) : null,
      scheduled_minor: sum((item) => item.total_minor),
      recorded_minor: sum((item) => item.recorded_minor),
    }
  }

  /** 工数の原価。作業日に効く単価を、案件の単価、会社に共通の単価の順に選ぶ。円未満は合計に一度だけ切り捨てる。 */
  private labor(props: Props) {
    let unrated = 0
    let yenMinutes = 0n

    for (const effort of props.efforts) {
      const rate = this.rateOn(props, effort.worked_on)

      if (rate === null) {
        unrated += effort.minutes
      } else {
        yenMinutes += BigInt(rate) * BigInt(effort.minutes)
      }
    }

    return {
      minutes: this.total(props.efforts.map((effort) => effort.minutes)),
      unrated_minutes: unrated,
      amount_minor: unrated > 0 ? null : Number(yenMinutes / 60n),
    }
  }

  private rateOn(props: Props, date: string) {
    const effective = props.rates
      .filter((rate) => rate.effective_on <= date)
      .toSorted((left, right) => right.effective_on.localeCompare(left.effective_on))

    return (
      (
        effective.find((rate) => rate.project_id === props.project.id) ??
        effective.find((rate) => rate.project_id === null)
      )?.hourly_yen ?? null
    )
  }

  private total(amounts: readonly number[]) {
    return amounts.reduce((sum, amount) => sum + amount, 0)
  }
}
