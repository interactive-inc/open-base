import type { TaxRatioValue } from "@open-base/core/accounting/tax/domain/values/tax-ratio.value"
import type { TaxRoundingValue } from "@open-base/core/accounting/tax/domain/values/tax-rounding.value"

type Props = Readonly<{
  rate: TaxRatioValue
  /** 税率のうちの国税の割合。地方消費税は差。 */
  national: TaxRatioValue
  reduced: boolean
}>

/** 消費税の税率と、その内訳。 */
export class TaxRateValue {
  readonly rate
  readonly national
  readonly reduced

  constructor(props: Props) {
    this.rate = props.rate
    this.national = props.national
    this.reduced = props.reduced
    Object.freeze(this)
  }

  /** 請求書で一つの組にまとめる税率か。同じ8%でも標準税率と軽減税率は分ける。 */
  equals(other: TaxRateValue) {
    return (
      this.reduced === other.reduced &&
      this.rate.compare(other.rate) === 0 &&
      this.national.compare(other.national) === 0
    )
  }

  /** 税抜の対価に足す税額。 */
  taxOn(exclusive: bigint, rounding: TaxRoundingValue) {
    return rounding.divide(exclusive * BigInt(this.rate.numerator), BigInt(this.rate.denominator))
  }

  /** 税込の対価に含まれる税額。税率の分だけ割り戻す。 */
  taxWithin(inclusive: bigint, rounding: TaxRoundingValue) {
    return rounding.divide(
      inclusive * BigInt(this.rate.numerator),
      BigInt(this.rate.denominator) + BigInt(this.rate.numerator),
    )
  }
}
