import { FixedAssetMonthValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"

type Props = Readonly<{ starts_on: string; ends_on: string }>

/** 事業年度。仕訳と帳簿の年度の締めと同じく、月の初日に始まり月の末日に終わる1か月から12か月。 */
export class FixedAssetYearValue {
  private static readonly MAX_MONTHS = 12

  readonly starts_on
  readonly ends_on

  constructor(props: Props) {
    if (!FixedAssetYearValue.isAligned(props)) {
      throw new Error("invalid fiscal year")
    }

    this.starts_on = props.starts_on
    this.ends_on = props.ends_on
    Object.freeze(this)
  }

  /** 償却を記録できる事業年度か。月の初日と末日に揃わない年度、12か月を超える年度は記録できない。 */
  static isFiscalYear(this: void, year: Props) {
    return FixedAssetYearValue.isAligned(year) && FixedAssetYearValue.isInRange(year)
  }

  /** 事業年度の中の月か。事業年度が正しくなければ、どの月も入らない。 */
  static includesMonth(this: void, year: Props, month: string) {
    return (
      FixedAssetYearValue.isFiscalYear(year) &&
      year.starts_on.slice(0, 7) <= month &&
      month <= year.ends_on.slice(0, 7)
    )
  }

  get first() {
    return FixedAssetMonthValue.of(this.starts_on)
  }

  get last() {
    return FixedAssetMonthValue.of(this.ends_on)
  }

  get months() {
    return this.first.countTo(this.last)
  }

  /** 償却を記録する月を含むか。償却を扱える西暦の範囲を出た事業年度には、どの月も入らない。 */
  includes(month: FixedAssetMonthValue) {
    return FixedAssetYearValue.includesMonth(this, month.value)
  }

  /** この事業年度の最後の日の翌日。 */
  get nextStartsOn() {
    return new Date(Date.parse(`${this.ends_on}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)
  }

  /** 12か月の次の事業年度。 */
  get following() {
    return new FixedAssetYearValue({
      starts_on: this.nextStartsOn,
      ends_on: FixedAssetMonthValue.of(this.nextStartsOn).plus(11).lastDay,
    })
  }

  private static isAligned(year: Props) {
    if (
      !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(year.starts_on) ||
      !/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(year.ends_on)
    ) {
      return false
    }

    const last = FixedAssetMonthValue.of(year.ends_on)
    const months = FixedAssetMonthValue.of(year.starts_on).countTo(last)

    return year.ends_on === last.lastDay && months >= 1 && months <= FixedAssetYearValue.MAX_MONTHS
  }

  /** 1900年から2999年までに始まり、終わるか。償却を記録する月の形と揃える。 */
  private static isInRange(year: Props) {
    return /^(19|2\d)/.test(year.starts_on) && /^(19|2\d)/.test(year.ends_on)
  }
}
