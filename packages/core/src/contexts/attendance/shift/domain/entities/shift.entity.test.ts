import type { ShiftChangeValue } from "@open-base/core/attendance/shift/domain/values/shift-change.value"
import { ShiftRepository } from "@open-base/core/attendance/shift/infrastructure/repositories/shift.repository"
import { expect, test } from "vitest"
import {
  ShiftEntity,
  type ShiftSnapshot,
} from "@open-base/core/attendance/shift/domain/entities/shift.entity"

const employee = crypto.randomUUID()
const id = crypto.randomUUID()
const start = Date.parse("2026-05-01T14:30:00.123Z")
function punch(previous: ShiftSnapshot | null, action: ShiftChangeValue["action"], offset: number) {
  const shift = ShiftEntity.change(
    previous,
    {
      id,
      action,
      expected_revision: previous ? previous.expected_revision + 1 : 0,
      reason: "Punch",
    },
    employee,
    new Date(start + offset),
    "Asia/Tokyo",
  )
  return shift ? ShiftRepository.revisionOf(shift) : undefined
}
test("日付をまたいでも出勤日のまま、複数休憩をミリ秒で控除する", () => {
  const first = punch(null, "clock_in", 0)!
  const pause = punch(first, "break_start", 1800000)!
  expect(punch(pause, "break_end", 1200000)).toBeUndefined()
  expect(punch(pause, "clock_out", 2000000)).toBeUndefined()
  const resumed = punch(pause, "break_end", 2400001)!
  const next = punch(resumed, "break_start", 2700000)!
  const end = punch(next, "break_end", 2850000)!
  const out = punch(end, "clock_out", 3600000)!
  expect(out).toMatchObject({ worked_ms: 2849999, business_date: "2026-05-01", status: "recorded" })
  expect(out.breaks).toHaveLength(2)
  expect(first.breaks).toHaveLength(0)
  expect(punch(out, "close", 3600001)?.pending?.action).toBe("close")
})
test("休憩の重複、期間外と未来の訂正を拒否する", () => {
  const time = (minute: number) => new Date(start + minute * 60000).toISOString()
  for (const [a, b] of [
    [9, 18],
    [-1, 1],
    [15, 31],
    [20, 19],
  ] as const) {
    const correction = {
      starts_at: time(0),
      ends_at: time(30),
      breaks: [
        { start: time(5), end: time(10) },
        { start: time(a), end: time(b) },
      ],
    }
    expect(
      ShiftEntity.change(
        null,
        { id, action: "correct", reason: "Missing", correction, expected_revision: 0 },
        employee,
        new Date(time(40)),
        "UTC",
      ),
    ).toBeNull()
  }
  expect(
    ShiftEntity.change(
      null,
      {
        id,
        action: "correct",
        reason: "Missing",
        expected_revision: 0,
        correction: { starts_at: time(0), ends_at: time(30), breaks: [] },
      },
      employee,
      new Date(time(20)),
      "UTC",
    ),
  ).toBeNull()
})
