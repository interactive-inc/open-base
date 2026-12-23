type Props = Readonly<{ numerator: number; denominator: number }>

/**
 * 税率と控除の割合を表す有理数。0.78%や101分の100を浮動小数点にすると誤差が積み上がるため、
 * 分子と分母の整数で持つ。
 */
export class TaxRatioValue {
  private static readonly LIMIT = 1_000_000

  readonly numerator
  readonly denominator

  constructor(props: Props) {
    this.numerator = props.numerator
    this.denominator = props.denominator

    if (!TaxRatioValue.isValid(props)) {
      throw new Error("invalid tax ratio")
    }

    Object.freeze(this)
  }

  /** 百分率の表示。10%は10、0.78%は0.78。表示だけに使い、計算には使わない。 */
  get percent() {
    return Number(((this.numerator * 100) / this.denominator).toFixed(4))
  }

  /** 大きければ正、小さければ負、100分の10と10分の1のように同じ割合なら0。 */
  compare(other: TaxRatioValue) {
    return this.numerator * other.denominator - other.numerator * this.denominator
  }

  private static isValid(props: Props) {
    return (
      Number.isInteger(props.numerator) &&
      Number.isInteger(props.denominator) &&
      props.numerator >= 0 &&
      props.denominator >= 1 &&
      props.numerator <= TaxRatioValue.LIMIT &&
      props.denominator <= TaxRatioValue.LIMIT
    )
  }
}
