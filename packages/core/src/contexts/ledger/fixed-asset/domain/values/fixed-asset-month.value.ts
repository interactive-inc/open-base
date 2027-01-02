type Props = Readonly<{ value: string }>

/** 暦の月（`YYYY-MM`）。償却を記録する月と、年度の始まりと終わりの月に使う。 */
export class FixedAssetMonthValue {
  readonly value

  constructor(props: Props) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(props.value)) {
      throw new Error("invalid month")
    }

    this.value = props.value
    Object.freeze(this)
  }

  /** 日付の月。 */
  static of(date: string) {
    return new FixedAssetMonthValue({ value: date.slice(0, 7) })
  }

  /** 月の数だけ後の月。 */
  plus(months: number) {
    const index = this.index + months
    const year = String(Math.floor(index / 12)).padStart(4, "0")

    return new FixedAssetMonthValue({
      value: `${year}-${String((index % 12) + 1).padStart(2, "0")}`,
    })
  }

  /** この月から終わりの月までの月の数。両端を含み、終わりが前なら0以下。 */
  countTo(end: FixedAssetMonthValue) {
    return end.index - this.index + 1
  }

  /** 月の末日。 */
  get lastDay() {
    const year = Number(this.value.slice(0, 4))
    const last = new Date(Date.UTC(year, Number(this.value.slice(5)), 0)).getUTCDate()

    return `${this.value}-${String(last).padStart(2, "0")}`
  }

  /** 月の通し番号。月の差を数えるときに使う。 */
  private get index() {
    return Number(this.value.slice(0, 4)) * 12 + Number(this.value.slice(5)) - 1
  }
}
