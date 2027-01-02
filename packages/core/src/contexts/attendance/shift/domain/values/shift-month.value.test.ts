import { expect, test } from "vitest"
import { ShiftMonthValue } from "@open-base/core/attendance/shift/domain/values/shift-month.value"

const hour = 3600000

test("月の健康管理の時間は日八時間超と区別し、八十時間ちょうどと一分超を分ける", () => {
  const month = "2099-02"
  const daily = new Map<string, number>()
  for (let day = 1; day <= 28; day++) {
    if (day % 7 !== 1) {
      daily.set(month + "-" + String(day).padStart(2, "0"), 10 * hour)
    }
  }
  expect(new ShiftMonthValue({ month, daily }).totals).toMatchObject({
    health_excess_ms: 80 * hour,
    health_over_80h: false,
  })
  daily.set("2099-02-28", 10 * hour + 60000)
  expect(new ShiftMonthValue({ month, daily }).totals).toEqual({
    days: 24,
    calendar_days: 28,
    worked_ms: 240 * hour + 60000,
    over_ms: 48 * hour + 60000,
    health_excess_ms: 80 * hour + 60000,
    health_over_80h: true,
  })
})

test("月をまたいだ週の六日目に八時間を計上し、日超過と法定休日を重ねない", () => {
  // 2025年1月27日が月曜。土曜が2月1日、日曜が法定休日。
  const daily = new Map(
    Array.from({ length: 5 }, (_, i) => ["2025-01-" + (27 + i), 8 * hour] as const),
  )
  daily.set("2025-02-01", 9 * hour)
  daily.set("2025-02-02", 10 * hour)
  daily.set("2025-02-03", 8 * hour + 1)
  const month = new ShiftMonthValue({ month: "2025-02", daily })
  expect(month.standardWeek(1, 0)).toMatchObject({
    holiday_ms: 10 * hour,
    daily_excess_ms: hour + 1,
    weekly_excess_ms: 8 * hour,
  })
  expect(month.totals.worked_ms).toBe(27 * hour + 1)
})
