type Props = Readonly<{ elapsedMs: number; breakMs: number }>

/** 勤務の長さから休憩の合計を引く。休憩の時刻が記録されていない勤務にも使える。 */
export class ShiftDurationValue {
  readonly elapsedMs: number
  readonly breakMs: number

  constructor(props: Props) {
    this.elapsedMs = props.elapsedMs
    this.breakMs = props.breakMs
    Object.freeze(this)
  }

  get workedMs() {
    if (
      !Number.isSafeInteger(this.elapsedMs) ||
      !Number.isSafeInteger(this.breakMs) ||
      this.breakMs < 0 ||
      this.breakMs >= this.elapsedMs
    ) {
      return null
    }

    return this.elapsedMs - this.breakMs
  }

  /** 分単位の台帳で、端数を丸めて受け付けない。 */
  get wholeMinutes() {
    const ms = this.workedMs

    return ms !== null && ms % 60000 === 0 ? ms / 60000 : null
  }
}
