type Props = Readonly<{
  offsetMinutes: number
  deadlineMinute: number
  weeklyDay: number
}>

/** 固定時差の現地日付で、期限が来たバックアップと取得範囲を点検する。 */
export class BackupPolicyValue {
  private readonly offsetMs: number
  private readonly deadlineMs: number
  private readonly weeklyDay: number

  constructor(props: Props) {
    if (
      !Number.isInteger(props.offsetMinutes) ||
      Math.abs(props.offsetMinutes) > 14 * 60 ||
      !Number.isInteger(props.deadlineMinute) ||
      props.deadlineMinute < 0 ||
      props.deadlineMinute >= 1440 ||
      !Number.isInteger(props.weeklyDay) ||
      props.weeklyDay < 0 ||
      props.weeklyDay > 6
    ) {
      throw new RangeError("invalid_backup_schedule")
    }

    this.offsetMs = props.offsetMinutes * 60000
    this.deadlineMs = props.deadlineMinute * 60000
    this.weeklyDay = props.weeklyDay

    Object.freeze(this)
  }

  /** 当日の締切を迎える直前までは、前日までの分だけを求める。 */
  dueDates(now: number) {
    const due = new Date(now + this.offsetMs - this.deadlineMs)
    const daysSinceWeekly = (due.getUTCDay() - this.weeklyDay + 7) % 7
    const weekly = new Date(due.getTime() - daysSinceWeekly * 86400000)
    const today = new Date(now + this.offsetMs)

    return {
      today: today.toISOString().slice(0, 10),
      daily: due.toISOString().slice(0, 10),
      weekly: weekly.toISOString().slice(0, 10),
    }
  }

  /** 復旧分も、記録にある対象日に実際に取得していることを調べる。 */
  capturedOn(day: string, capturedAt: number, now: number): boolean {
    if (!Number.isSafeInteger(capturedAt) || !Number.isSafeInteger(now) || capturedAt > now) {
      return false
    }

    const local = new Date(capturedAt + this.offsetMs)

    return Number.isFinite(local.getTime()) && local.toISOString().slice(0, 10) === day
  }

  /** 空の対象にもページの一覧が必要。内容の検証は実際にページを読む側が行う。 */
  covers(required: ReadonlySet<string>, available: ReadonlySet<string>, pages: unknown): boolean {
    if (
      !pages ||
      typeof pages !== "object" ||
      Array.isArray(pages) ||
      Object.keys(pages).length !== required.size
    ) {
      return false
    }

    for (const key of required) {
      if (
        !available.has(key) ||
        !Object.hasOwn(pages, key) ||
        !Array.isArray((pages as Record<string, unknown>)[key])
      ) {
        return false
      }
    }

    return true
  }
}
