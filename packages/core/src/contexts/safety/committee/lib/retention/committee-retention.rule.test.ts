import { expect, test } from "vitest"
import { CommitteeRetentionRule } from "@open-base/core/safety/committee/lib/retention/committee-retention.rule"

test("議事の記録は最後の版を記録した日から3年残す", () => {
  expect(CommitteeRetentionRule.committeeMeetingRetainUntil("2027-04-10")).toBe("2030-04-10")
})

test("うるう日に記録した議事は保存最終年の3月1日まで残す", () => {
  expect(CommitteeRetentionRule.committeeMeetingRetainUntil("2028-02-29")).toBe("2031-03-01")
})
