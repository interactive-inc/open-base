import { expect, test } from "vitest"
import { HealthRetentionValue } from "@open-base/core/safety/health/domain/values/health-retention.value"

test("健康診断、面接指導、同意を得た結果は最後の版を記録した日から5年残す", () => {
  expect(
    new HealthRetentionValue({ type: "checkup", last_recorded_on: "2027-04-10" }).retainUntil,
  ).toBe("2032-04-10")
  expect(
    new HealthRetentionValue({ type: "interview", last_recorded_on: "2028-02-29" }).retainUntil,
  ).toBe("2033-03-01")
  expect(
    new HealthRetentionValue({ type: "stress_check_result", last_recorded_on: "2027-04-10" })
      .retainUntil,
  ).toBe("2032-04-10")
  expect(
    new HealthRetentionValue({ type: "stress_check_round", last_recorded_on: "2027-04-10" })
      .retainUntil,
  ).toBeNull()
})

test("規則の版は条文と確かめた日を持つ", () => {
  const rule = new HealthRetentionValue({
    type: "checkup",
    last_recorded_on: "2027-04-10",
  }).rule
  expect(rule?.sources.join(" ")).toContain("第51条")
  expect(rule?.reviewed).toBe("2026-12-20")
})
