type Props = Readonly<{
  orders: readonly Readonly<{ currency: string; quantity: number; amount_minor: number }>[]
  issues: Readonly<{
    quantity: number
    amount_yen: number | null
    unavailable: string | null
  }> | null
}>

/**
 * 商品の粗利（円）。受注した額から、受注した数量に期間の出庫の平均の原価を掛けた額を引く。受注と出庫の月がずれても、数量を
 * 揃えて比べられる。円未満の原価は切り捨てる。出庫の無い商品、原価の分からない商品、円でない受注のある商品は null にして
 * 理由を返す。
 */
export class OfferingProfitService {
  calculate(props: Props) {
    const yen = props.orders.find((order) => order.currency === "JPY")
    const quantity = yen?.quantity ?? 0
    const amount = yen?.amount_minor ?? 0

    const unavailable = props.orders.some((order) => order.currency !== "JPY")
      ? "foreign_currency"
      : (props.issues?.unavailable ??
        (props.issues === null || props.issues.quantity === 0 ? "inventory_issue_missing" : null))

    const cost =
      unavailable !== null || props.issues === null || props.issues.amount_yen === null
        ? null
        : Number(
            (BigInt(props.issues.amount_yen) * BigInt(quantity)) / BigInt(props.issues.quantity),
          )

    return {
      ordered_quantity: quantity,
      ordered_minor: amount,
      issued_quantity: props.issues?.quantity ?? 0,
      issued_cost_minor: props.issues?.amount_yen ?? null,
      cost_minor: cost,
      gross_profit_minor: cost === null ? null : amount - cost,
      unavailable: unavailable === null ? [] : [unavailable],
    }
  }
}
