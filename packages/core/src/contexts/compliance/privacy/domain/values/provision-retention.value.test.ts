import { expect, test } from "vitest"
import { provisionRetentionRules } from "@open-base/core/compliance/privacy/lib/provision-retention-rules"

test("契約書で代えた記録は最後の提供から1年、一括と都度の記録は3年保存する", () => {
  expect(provisionRetentionRules.provisionRetainUntil("contract", "2027-04-10")).toBe("2028-04-10")
  expect(provisionRetentionRules.provisionRetainUntil("bulk", "2027-04-10")).toBe("2030-04-10")
  expect(provisionRetentionRules.provisionRetainUntil("each", "2027-04-10")).toBe("2030-04-10")
})

test("2月29日はSQLiteの日付の計算と同じく翌年の3月1日にする", () => {
  expect(provisionRetentionRules.provisionRetainUntil("contract", "2028-02-29")).toBe("2029-03-01")
})
