import { calendarDate, lastDayOfMonth } from "@open-base/core/lib/utils"

type Props = Readonly<{
  month: string
  /** 出勤日ごとの実働。月初の週を含めるため、前月末の最大六日分も受け取る。 */
  daily: ReadonlyMap<string, number>
}>

/** 暦月の勤務実績。健康管理用の月間時間と通常制の週単位の集計を混ぜない。 */
export class ShiftMonthValue {
  readonly month
  private readonly daily

  constructor(props: Props) {
    this.month = props.month
    this.daily = new Map(props.daily)
    Object.freeze(this)
  }

  get totals() {
    let days = 0
    let worked = 0
    let excess = 0

    for (const entry of this.daily) {
      if (entry[0].slice(0, 7) === this.month) {
        days++
        worked += entry[1]
        excess += Math.max(entry[1] - 8 * 3600000, 0)
      }
    }

    const calendarDays = Number(lastDayOfMonth(this.month).slice(-2))
    // 七で割る前に比較する。月を通算し、日々の端数を切り捨てない。
    const health = Math.max(worked * 7 - calendarDays * 40 * 3600000, 0)

    return {
      days,
      worked_ms: worked,
      over_ms: excess,
      health_excess_ms: health / 7,
      health_over_80h: health > 80 * 3600000 * 7,
      calendar_days: calendarDays,
    }
  }

  /** 通常の週四十時間制。指定された法定休日と日八時間の超過分は週の集計から除く。 */
  standardWeek(weekStart: number, holiday: number) {
    const weeks = new Map<number, number>()
    let holidayMs = 0
    let dailyMs = 0
    let weeklyMs = 0

    for (const date of Array.from(this.daily.keys()).sort()) {
      const time = Date.parse(date)
      const day = new Date(time).getUTCDay()
      const week = time - ((day - weekStart + 7) % 7) * 86400000
      const ms = this.daily.get(date)!
      const current = date.slice(0, 7) === this.month

      if (day === holiday) {
        if (current) {
          holidayMs += ms
        }

        continue
      }

      const before = weeks.get(week) ?? 0
      const after = before + Math.min(ms, 8 * 3600000)

      weeks.set(week, after)

      if (current) {
        dailyMs += Math.max(ms - 8 * 3600000, 0)
        weeklyMs += Math.max(after - Math.max(before, 40 * 3600000), 0)
      }
    }

    return {
      week_start: weekStart,
      statutory_holiday: holiday,
      holiday_ms: holidayMs,
      daily_excess_ms: dailyMs,
      weekly_excess_ms: weeklyMs,
    }
  }

  /** 出勤日から退勤直前までに、指定された休日の始まりと終わりのどちらを通ったか。 */
  static holidayBoundary(
    businessDate: string,
    endsAt: string,
    zone: string,
    holiday: number,
  ): "enter" | "exit" | "both" | null {
    const last = calendarDate(Date.parse(endsAt) - 1, zone)
    const days = (Date.parse(last) - Date.parse(businessDate)) / 86400000
    const untilHoliday = (holiday - new Date(businessDate).getUTCDay() + 7) % 7
    const enter = days >= (untilHoliday || 7)
    const exit = days > untilHoliday

    return enter && exit ? "both" : enter ? "enter" : exit ? "exit" : null
  }
}
