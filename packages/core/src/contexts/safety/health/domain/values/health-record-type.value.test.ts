import { expect, test } from "vitest"
import { HealthRecordTypeValue } from "@open-base/core/safety/health/domain/values/health-record-type.value"

test("ストレスチェックの実施と個人の結果は同じ範囲で受け持つ", () => {
  expect(new HealthRecordTypeValue({ value: "checkup" }).scope).toBe("checkup")
  expect(new HealthRecordTypeValue({ value: "interview" }).scope).toBe("interview")
  expect(new HealthRecordTypeValue({ value: "stress_check_round" }).scope).toBe("stress_check")
  expect(new HealthRecordTypeValue({ value: "stress_check_result" }).scope).toBe("stress_check")
})
