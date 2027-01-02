import { expect, test } from "vitest"
import { ReadShiftMonthTotals } from "@open-base/core/attendance/shift/interface/queries/read-shift-month-totals"
import type { Context } from "@open-base/core/lib/database/execution-context"

const query = new ReadShiftMonthTotals({} as Context)
const range = { from: "2025-06", to: "2025-06", weekStart: 1, holiday: 0 }
const shift = {
  employee_id: "worker",
  business_date: "2025-06-01",
  time_zone: "Asia/Tokyo",
  ends_at: "2025-06-01T18:00:00.000Z",
  id: "sunday",
  revision: 2,
  status: "recorded",
  pending: null,
  worked_ms: 4 * 3600000,
  blocker_id: null,
  blocker_revision: null,
}
const prior = {
  ...shift,
  id: "saturday",
  business_date: "2025-05-31",
  ends_at: "2025-05-31T18:00:00.000Z",
}

test("月初の週に前月から休日に入った勤務と当月の休日から出た勤務を版つきで示す", () => {
  const totals = query.read([prior, shift], "2025-07-01", range)
  expect(totals).toHaveLength(1)
  expect(totals[0]?.standard_week).toMatchObject({
    basis: "business_date",
    holiday_ms: shift.worked_ms,
    previous_shifts: [{ id: prior.id, revision: 2 }],
    holiday_review: [
      { id: prior.id, revision: 2, boundary: "enter" },
      { id: shift.id, revision: 2, boundary: "exit" },
    ],
  })
})

test("会社の午前零時ちょうどで退勤すれば当日まで、1ミリ秒後なら休日境界を通る", () => {
  const check = (ms: string) =>
    query.read([{ ...prior, ends_at: "2025-05-31T15:00:00." + ms + "Z" }], "2025-07-01", {
      ...range,
      from: "2025-05",
    })[0]?.standard_week
  expect(check("000")).toMatchObject({ holiday_ms: 0, holiday_review: [] })
  expect(check("001")).toMatchObject({
    holiday_ms: 0,
    holiday_review: [{ id: prior.id, revision: 2, boundary: "enter" }],
  })
})

test("休日全体をまたぐ勤務は一件で示し、重複保留や前の週を足さない", () => {
  const long = { ...prior, ends_at: shift.ends_at, worked_ms: 28 * 3600000 }
  const week = (row: typeof long) =>
    query.read([row], "2025-07-01", { ...range, from: "2025-05" })[0]?.standard_week
  expect(week(long)?.holiday_review).toEqual([{ id: prior.id, revision: 2, boundary: "both" }])
  expect(
    query.read([{ ...long, blocker_id: "old", blocker_revision: 1 }], "2025-07-01", {
      ...range,
      from: "2025-05",
    })[0]?.standard_week?.holiday_review,
  ).toEqual([])
  expect(
    query.read([prior, shift], "2025-07-01", { ...range, weekStart: 0 })[0]?.standard_week
      ?.holiday_review,
  ).toEqual([{ id: shift.id, revision: 2, boundary: "exit" }])
})
