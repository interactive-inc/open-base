import { ShiftChangeValue } from "@open-base/core/attendance/shift/domain/values/shift-change.value"
import { expect, test } from "vitest"
import { ShiftEntity } from "@open-base/core/attendance/shift/domain/entities/shift.entity"

const employee = crypto.randomUUID()
const id = crypto.randomUUID()
const start = Date.parse("2026-05-01T14:30:00.123Z")

function punch(previous: ShiftEntity | null, action: ShiftChangeValue["action"], offset: number) {
  const command = new ShiftChangeValue({
    id,
    action,
    expected_revision: previous?.revision ?? 0,
    reason: "Punch",
  })
  const now = new Date(start + offset)

  return previous
    ? previous.change(command, { employeeId: employee, now, approval: null })
    : ShiftEntity.open(command, { employeeId: employee, now, zone: "Asia/Tokyo" })
}

test("日付をまたいでも出勤日のまま、複数休憩をミリ秒で控除する", () => {
  const first = punch(null, "clock_in", 0)!
  const pause = punch(first, "break_start", 1800000)!
  expect(punch(pause, "break_end", 1200000)).toBeNull()
  expect(punch(pause, "clock_out", 2000000)).toBeNull()
  const resumed = punch(pause, "break_end", 2400001)!
  const next = punch(resumed, "break_start", 2700000)!
  const end = punch(next, "break_end", 2850000)!
  const out = punch(end, "clock_out", 3600000)!
  expect(out).toMatchObject({ workedMs: 2849999, businessDate: "2026-05-01", status: "recorded" })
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
      ShiftEntity.open(
        new ShiftChangeValue({
          id,
          action: "correct",
          reason: "Missing",
          correction,
          expected_revision: 0,
        }),
        { employeeId: employee, now: new Date(time(40)), zone: "UTC" },
      ),
    ).toBeNull()
  }
  expect(
    ShiftEntity.open(
      new ShiftChangeValue({
        id,
        action: "correct",
        reason: "Missing",
        expected_revision: 0,
        correction: { starts_at: time(0), ends_at: time(30), breaks: [] },
      }),
      { employeeId: employee, now: new Date(time(20)), zone: "UTC" },
    ),
  ).toBeNull()
})

test("休憩の回数で打刻、締め、訂正を断らない", () => {
  const count = 200
  let shift = punch(null, "clock_in", 0)!
  for (let index = 0; index < count; index += 1) {
    shift = punch(shift, "break_start", index * 2000 + 1000)!
    shift = punch(shift, "break_end", index * 2000 + 2000)!
  }
  const recorded = punch(shift, "clock_out", count * 2000 + 1000)!
  expect(recorded.breaks).toHaveLength(count)
  expect(recorded.workedMs).toBe(count * 1000 + 1000)
  const closing = punch(recorded, "close", count * 2000 + 2000)!
  expect(closing.pending?.timeline?.breaks).toHaveLength(count)
  expect(closing.approvalPayload?.attendance_record).toContain(shift.breaks.at(-1)!.start)
})
