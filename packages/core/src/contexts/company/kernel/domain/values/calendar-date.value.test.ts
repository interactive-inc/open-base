import { InvalidCalendarDateError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { describe, expect, test } from "vitest"

describe("CalendarDate", () => {
  test("accepts real canonical dates including leap day", () => {
    expect(CalendarDateValue.isValid("2024-02-29")).toBe(true)
  })

  test("rejects impossible and non-canonical dates without runtime timezone", () => {
    for (const value of ["0000-01-01", "2025-02-29", "2026-13-01", "2026-1-01"]) {
      expect(CalendarDateValue.isValid(value)).toBe(false)
    }
  })
})

test("実在する暦日を復元する", () => {
  expect(String(CalendarDateValue.restore("2026-12-31"))).toBe("2026-12-31")
})

test("不正な暦日の復元を拒否する", () => {
  for (const value of ["0000-01-01", "2025-02-29", "2026-13-01", "2026-1-01"]) {
    expect(() => CalendarDateValue.restore(value)).toThrow(InvalidCalendarDateError)
  }
})

test("日付を保持し、翌暦日の計算で元の日を変えない", () => {
  const date = CalendarDateValue.create("2024-02-28")
  if (date instanceof Error) {
    throw date
  }
  expect(date.next()).toBe("2024-02-29")
  expect(date.date).toBe("2024-02-28")
  expect(Object.isFrozen(date)).toBe(true)
  expect(CalendarDateValue.create("2025-02-29")).toBeInstanceOf(Error)
})
