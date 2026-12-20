import { expect, test } from "vitest"
import {
  checkupOpinionDueOn,
  healthRetainUntil,
  isHealthRetentionOver,
} from "@open-base/core/safety/health/domain/values/health-retention.value"
import { healthRetentionRuleOn } from "@open-base/core/safety/health/domain/catalogs/health-retention-rule.catalog"

test("健康診断、面接指導、同意を得た結果は最後の版を記録した日から5年残す", () => {
  expect(healthRetainUntil("checkup", "2027-04-10")).toBe("2032-04-10")
  expect(healthRetainUntil("interview", "2028-02-29")).toBe("2033-03-01")
  expect(healthRetainUntil("stress_check_result", "2027-04-10")).toBe("2032-04-10")
  expect(healthRetainUntil("stress_check_round", "2027-04-10")).toBeNull()
})

test("保存の最後の日を過ぎた日だけ消去でき、期間の定めの無い記録は消さない", () => {
  expect(isHealthRetentionOver("checkup", "2027-04-10", "2032-04-10")).toBe(false)
  expect(isHealthRetentionOver("checkup", "2027-04-10", "2032-04-11")).toBe(true)
  expect(isHealthRetentionOver("stress_check_round", "2000-01-01", "2099-01-01")).toBe(false)
})

test("規則の版は条文と確かめた日を持つ", () => {
  const rule = healthRetentionRuleOn("2027-04-10")
  expect(rule?.sources.join(" ")).toContain("第51条")
  expect(rule?.reviewed).toBe("2026-12-20")
})

test("意見を聴く日の目安は実施の日から3か月、自ら受けた結果は出した日から2か月", () => {
  expect(
    checkupOpinionDueOn({ kind: "periodic", examined_on: "2027-03-01", submitted_on: null }),
  ).toBe("2027-06-01")
  expect(
    checkupOpinionDueOn({
      kind: "self_initiated",
      examined_on: "2027-03-01",
      submitted_on: "2027-03-10",
    }),
  ).toBe("2027-05-10")
  expect(
    checkupOpinionDueOn({
      kind: "submitted",
      examined_on: "2027-03-01",
      submitted_on: "2027-03-10",
    }),
  ).toBe("2027-06-10")
  expect(
    checkupOpinionDueOn({ kind: "submitted", examined_on: "2027-03-01", submitted_on: null }),
  ).toBeNull()
})
