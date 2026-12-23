type Props = Readonly<{
  period_key: string
  starts_on: string
  ends_on: string
  month_count: number
}>

/** 締める単位。暦の月か、月の初日に始まり月の末日に終わる1か月から12か月の事業年度。 */
type Period =
  | Readonly<{ type: "month"; month: string }>
  | Readonly<{ type: "year"; starts_on: string; ends_on: string }>

/** 締める期間の識別と、暦の日付の範囲。 */
export class JournalPeriodRangeValue {
  private static readonly MAX_MONTHS = 12

  readonly period_key
  readonly starts_on
  readonly ends_on
  readonly month_count

  private constructor(props: Props) {
    this.period_key = props.period_key
    this.starts_on = props.starts_on
    this.ends_on = props.ends_on
    this.month_count = props.month_count
    Object.freeze(this)
  }

  /** 月の初日と末日に揃わない年度、12か月を超える年度は締める単位にならないので null。 */
  static of(period: Period) {
    if (period.type === "month") {
      return new JournalPeriodRangeValue({
        period_key: `month:${period.month}`,
        starts_on: `${period.month}-01`,
        ends_on: JournalPeriodRangeValue.lastDayOf(period.month),
        month_count: 1,
      })
    }

    const first = period.starts_on.slice(0, 7)
    const last = period.ends_on.slice(0, 7)

    const count =
      JournalPeriodRangeValue.serialOf(last) - JournalPeriodRangeValue.serialOf(first) + 1

    if (
      period.starts_on !== `${first}-01` ||
      period.ends_on !== JournalPeriodRangeValue.lastDayOf(last) ||
      count < 1 ||
      count > JournalPeriodRangeValue.MAX_MONTHS
    ) {
      return null
    }

    return new JournalPeriodRangeValue({
      period_key: `year:${period.starts_on}..${period.ends_on}`,
      starts_on: period.starts_on,
      ends_on: period.ends_on,
      month_count: count,
    })
  }

  /** 同じ日を含むか。 */
  overlaps(other: JournalPeriodRangeValue) {
    return this.starts_on <= other.ends_on && other.starts_on <= this.ends_on
  }

  /** 相手の範囲を全て含むか。 */
  covers(other: JournalPeriodRangeValue) {
    return this.starts_on <= other.starts_on && other.ends_on <= this.ends_on
  }

  /** 西暦0年の1月から数えた月の番号。 */
  private static serialOf(month: string) {
    return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1
  }

  private static lastDayOf(month: string) {
    const day = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0))

    return `${month}-${day.getUTCDate()}`
  }
}
