const DAY = 86_400_000

type Props = Readonly<{ starts_on: string; ends_on: string }>

/** 工程の予定の期間。 */
export class PlanScheduleValue {
  readonly starts_on
  readonly ends_on

  constructor(props: Props) {
    this.starts_on = props.starts_on
    this.ends_on = props.ends_on
    Object.freeze(this)
  }

  /** 当初の予定（最初の版）との差の日数。正の値は後ろへ、負の値は前へずれたことを表す。 */
  varianceFrom(baseline: PlanScheduleValue) {
    return {
      start_variance_days: this.daysBetween(baseline.starts_on, this.starts_on),
      end_variance_days: this.daysBetween(baseline.ends_on, this.ends_on),
    }
  }

  private daysBetween(from: string, to: string) {
    return Math.round((Date.parse(to) - Date.parse(from)) / DAY)
  }
}
