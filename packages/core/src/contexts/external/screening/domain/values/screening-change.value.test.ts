import { expect, test } from "vitest"
import { ScreeningChangeValue } from "@open-base/core/external/screening/domain/values/screening-change.value"
import {
  cleared,
  screeningOf,
} from "@open-base/core/external/screening/test/screening.test-support"

const create = (extra: Parameters<typeof screeningOf>[0]) =>
  new ScreeningChangeValue(screeningOf(extra))

test("確認した版は、期限と方法が分からなくても受け、長い覚え書きも受ける", () => {
  expect(
    create({ ...cleared, valid_until: null, method: null, note: "a".repeat(20000) }),
  ).toMatchObject({ result: "clear", checked_on: "2027-04-01", valid_until: null })
  expect(create({ ...cleared, valid_until: cleared.checked_on }).valid_until).toBe("2027-04-01")
})

test("結果と確認した日は、確認した版だけが必ず持つ", () => {
  for (const extra of [
    { ...cleared, result: null },
    { ...cleared, checked_on: null },
    { ...cleared, valid_until: "2027-03-31" },
    { result: "concern" as const },
    { checked_on: "2027-04-01" },
    { valid_until: "2027-04-01" },
    { method: "Public records" },
    { ...cleared, status: "cancelled" as const },
    { reason: " " },
  ]) {
    expect(() => create(extra)).toThrow()
  }
})
