type Props = Readonly<{ scale: number; target: string; values: readonly string[] }>

/** 同じ定義の版に対する実績値だけを、指標の最小単位で集計する。 */
export class IndicatorSummaryValue {
  readonly count
  readonly sum
  readonly average
  readonly sum_to_target_percent
  readonly average_to_target_percent

  constructor(props: Props) {
    if (props.values.length === 0) {
      throw new RangeError("indicator_summary_empty")
    }

    const target = BigInt(props.target.replace(".", ""))
    const total = props.values.reduce((sum, value) => sum + BigInt(value.replace(".", "")), 0n)
    const count = BigInt(props.values.length)

    this.count = props.values.length
    this.sum = this.decimal(total, 1n, props.scale)
    this.average = this.decimal(total, count, props.scale)
    this.sum_to_target_percent = target === 0n ? null : this.decimal(total * 10000n, target, 2)

    this.average_to_target_percent =
      target === 0n ? null : this.decimal(total * 10000n, target * count, 2)

    Object.freeze(this)
  }

  /** 比率は丸める前の実績から計算し、最後に一度だけ四捨五入する。 */
  private decimal(numerator: bigint, denominator: bigint, scale: number) {
    const n = numerator < 0n ? -numerator : numerator
    const d = denominator < 0n ? -denominator : denominator
    const rounded = (n + d / 2n) / d
    const sign = rounded !== 0n && numerator < 0n !== denominator < 0n ? "-" : ""
    const digits = String(rounded).padStart(scale + 1, "0")

    return sign + (scale === 0 ? digits : digits.slice(0, -scale) + "." + digits.slice(-scale))
  }
}
