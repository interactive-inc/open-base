import { expect, test } from "vitest"
import { DrivingRetentionRule } from "@open-base/core/safety/driving/lib/retention/driving-retention.rule"

test("酒気帯びの確認の記録は最後の版を記録した日から1年残し、日誌と点検は期間を当てない", () => {
  expect(DrivingRetentionRule.drivingRecordRetainUntil("alcohol_check", "2027-04-10")).toBe(
    "2028-04-10",
  )
  expect(DrivingRetentionRule.drivingRecordRetainUntil("driving_log", "2027-04-10")).toBeNull()
  expect(
    DrivingRetentionRule.drivingRecordRetainUntil("detector_maintenance", "2027-04-10"),
  ).toBeNull()
})

test("確認の記録の保存は2022年4月1日の施行より前の記録に当てない", () => {
  expect(DrivingRetentionRule.drivingRecordRetainUntil("alcohol_check", "2022-04-01")).toBe(
    "2023-04-01",
  )
  expect(DrivingRetentionRule.drivingRecordRetainUntil("alcohol_check", "2022-03-31")).toBeNull()
})
