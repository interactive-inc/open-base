import { test, expect } from "vitest"
import { ShiftDurationValue } from "@open-base/core/attendance/shift/domain/values/shift-duration.value"

test("休憩が勤務を超える場合と分未満の端数を区別する", () => {
  const duration = (breakMs: number) => new ShiftDurationValue({ elapsedMs: 120000, breakMs })
  expect(duration(60000).wholeMinutes).toBe(1)
  expect(duration(1).workedMs).toBe(119999)
  expect(duration(1).wholeMinutes).toBeNull()
  for (const ms of [-1, 120000, 120001, NaN]) {
    expect(duration(ms).workedMs).toBeNull()
  }
})
