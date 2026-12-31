type Props = Readonly<{
  line: Readonly<{ quantity: number; amountMinor: number }>
  quantity: number
  stepMinor: number
  others: readonly Readonly<{ quantity: number; isPosted: boolean }>[]
}>

/**
 * 同一の明細を数量で配分する。取り消した案件は呼び出し側で除く。
 * ほかの案件も同じ単位で切り捨てた場合に使い、最後の計上だけに残額を含める。
 */
export class RevenueAllocationValue {
  readonly amountMinor: number

  constructor(props: Props) {
    if (!Number.isSafeInteger(props.stepMinor) || props.stepMinor < 1) {
      throw new RangeError("Invalid allocation step")
    }

    const share = (part: number) =>
      part === props.line.quantity
        ? props.line.amountMinor
        : Math.floor((props.line.amountMinor * part) / props.line.quantity / props.stepMinor) *
          props.stepMinor

    const complete =
      props.others.every((part) => part.isPosted) &&
      props.others.reduce((sum, part) => sum + part.quantity, props.quantity) ===
        props.line.quantity

    this.amountMinor = complete
      ? props.others.reduce((rest, part) => rest - share(part.quantity), props.line.amountMinor)
      : share(props.quantity)

    Object.freeze(this)
  }
}
