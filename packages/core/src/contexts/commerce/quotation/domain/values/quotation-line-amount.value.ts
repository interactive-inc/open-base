type Props = Readonly<{ quantity: number; unit_minor: number; discount_minor: number }>

/** 見積に記載し、受注で合意する一行の金額。値引きは単価でなく行全体に一度適用する。 */
export class QuotationLineAmountValue {
  readonly subtotalMinor
  readonly amountMinor
  readonly isValid

  constructor(props: Props) {
    this.subtotalMinor = props.quantity * props.unit_minor
    this.amountMinor = this.subtotalMinor - props.discount_minor

    this.isValid =
      Number.isSafeInteger(props.quantity) &&
      props.quantity > 0 &&
      Number.isSafeInteger(props.unit_minor) &&
      props.unit_minor >= 0 &&
      Number.isSafeInteger(props.discount_minor) &&
      props.discount_minor >= 0 &&
      Number.isSafeInteger(this.subtotalMinor) &&
      this.amountMinor >= 0

    Object.freeze(this)
  }

  /** 各行の値引き後に合計する。値引き前の総額が安全な整数の範囲を超える場合もある。 */
  static totalMinor(lines: readonly Props[]) {
    return lines.reduce((sum, line) => sum + new QuotationLineAmountValue(line).amountMinor, 0)
  }
}
