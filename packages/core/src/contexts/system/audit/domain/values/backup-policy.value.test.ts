import { BackupPolicyValue } from "@open-base/core/system/audit/domain/values/backup-policy.value"
import { expect, test } from "vitest"

const schedule = { offsetMinutes: 120, deadlineMinute: 300, weeklyDay: 1 }
const policy = new BackupPolicyValue(schedule)
const due = Date.parse("2024-01-01T03:00:00Z")

test("週初めと年初めに締切の直前と直後を区別する", () => {
  expect(policy.dueDates(due - 1)).toEqual({
    today: "2024-01-01",
    daily: "2023-12-31",
    weekly: "2023-12-25",
  })
  expect(policy.dueDates(due)).toEqual({
    today: "2024-01-01",
    daily: "2024-01-01",
    weekly: "2024-01-01",
  })
})

test("負の時差で先月の日付と週の締切を求める", () => {
  const west = new BackupPolicyValue({ offsetMinutes: -210, deadlineMinute: 0, weeklyDay: 0 })
  expect(west.dueDates(Date.parse("2024-03-01T03:29:59Z"))).toEqual({
    today: "2024-02-29",
    daily: "2024-02-29",
    weekly: "2024-02-25",
  })
})

test("復旧した記録に別の日、未来、無効な時刻を使えない", () => {
  expect(policy.capturedOn("2024-01-01", Date.parse("2023-12-31T22:00:00Z"), due)).toBe(true)
  for (const at of [Date.parse("2023-12-31T21:59:59Z"), due + 1, NaN, Number.MAX_SAFE_INTEGER]) {
    expect(policy.capturedOn("2024-01-01", at, due)).toBe(false)
  }
})

test("取得時点の対象、空の記録、不足、対象外の追加を区別する", () => {
  const expected = new Set(["a", "b"])
  const available = new Set(["a", "b", "c"])
  expect(policy.covers(expected, available, { a: [], b: [{}] })).toBe(true)
  expect(policy.covers(expected, new Set(["a"]), { a: [], b: [] })).toBe(false)
  for (const pages of [
    undefined,
    null,
    [],
    { a: [] },
    { a: [], b: {} },
    { a: [], c: [] },
    { a: [], b: [], c: [] },
    Object.create({ a: [], b: [] }),
  ]) {
    expect(policy.covers(expected, available, pages)).toBe(false)
  }
})

test("不正な時差や曜日、日をまたぐ締切を設定できない", () => {
  for (const change of [
    { offsetMinutes: 841 },
    { weeklyDay: 7 },
    { weeklyDay: -1 },
    { deadlineMinute: 1440 },
    { deadlineMinute: 0.5 },
  ]) {
    expect(() => new BackupPolicyValue({ ...schedule, ...change })).toThrow(
      "invalid_backup_schedule",
    )
  }
})
