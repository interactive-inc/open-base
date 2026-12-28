type Props = Readonly<{ elapsedMs: number; breakMs: number }>

/** 勤務の長さから休憩の合計を引く。休憩の時刻が記録されていない勤務にも使える。 */
export class ShiftDurationValue {
  constructor(private readonly props: Props) {
    Object.freeze(this)
  }

  get workedMs() {
    const { elapsedMs, breakMs } = this.props

    if (
      !Number.isSafeInteger(elapsedMs) ||
      !Number.isSafeInteger(breakMs) ||
      breakMs < 0 ||
      breakMs >= elapsedMs
    ) {
      return null
    }

    return elapsedMs - breakMs
  }

  /** 分単位の台帳で、端数を丸めて受け付けない。 */
  get wholeMinutes() {
    const ms = this.workedMs

    return ms !== null && ms % 60000 === 0 ? ms / 60000 : null
  }
}
