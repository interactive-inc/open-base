import { expect, test } from "vitest"
import { DrivingRetentionValue } from "@open-base/core/safety/driving/domain/values/driving-retention.value"

test("酒気帯びの確認の記録は最後の版を記録した日から1年残し、日誌と点検は期間を当てない", () => {
  expect(
    new DrivingRetentionValue({ target: "alcohol_check", last_recorded_on: "2027-04-10" })
      .retainUntil,
  ).toBe("2028-04-10")
  expect(
    new DrivingRetentionValue({ target: "driving_log", last_recorded_on: "2027-04-10" })
      .retainUntil,
  ).toBeNull()
  expect(
    new DrivingRetentionValue({ target: "detector_maintenance", last_recorded_on: "2027-04-10" })
      .retainUntil,
  ).toBeNull()
})

test("確認の記録の保存は2022年4月1日の施行より前の記録に当てない", () => {
  expect(
    new DrivingRetentionValue({ target: "alcohol_check", last_recorded_on: "2022-04-01" })
      .retainUntil,
  ).toBe("2023-04-01")
  expect(
    new DrivingRetentionValue({ target: "alcohol_check", last_recorded_on: "2022-03-31" })
      .retainUntil,
  ).toBeNull()
})
