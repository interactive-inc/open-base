import { expect, test } from "vitest"
import { ActivityChangeValue } from "@open-base/core/commerce/activity/domain/values/activity-change.value"

const props = {
  id: "00000000-0000-4000-8000-000000000001",
  expectedRevision: 0,
  opportunityId: "00000000-0000-4000-8000-000000000002",
  name: " 電話 ",
  channel: "call",
  occurredAt: "2026-01-01T09:00:00+09:00",
  notes: " 日程を確認 ",
  status: "recorded",
} as const

test("営業活動の変更は検証した各項目を保持し、元の入力を変更しない", () => {
  const input = { ...props, reason: " 訂正 " }
  const change = new ActivityChangeValue(input)
  expect(change).toEqual({ ...props, name: "電話", notes: "日程を確認", reason: "訂正" })
  expect(input.reason).toBe(" 訂正 ")
  expect(Object.isFrozen(change)).toBe(true)
})

test("不正な版、日時、空の内容を持つ変更を作れない", () => {
  for (const invalid of [{ expectedRevision: -1 }, { occurredAt: "2026-01-01" }, { notes: " " }]) {
    expect(() => new ActivityChangeValue({ ...props, ...invalid })).toThrow()
  }
})
