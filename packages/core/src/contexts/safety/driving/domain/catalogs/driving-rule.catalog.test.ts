import { expect, test } from "vitest"
import { drivingRecordRetainUntil } from "@open-base/core/safety/driving/domain/catalogs/driving-retention-rule.catalog"
import {
  drivingManagerNoticeDueOn,
  drivingManagerRuleOn,
} from "@open-base/core/safety/driving/domain/catalogs/driving-manager-rule.catalog"

test("酒気帯びの確認の記録は最後の版を記録した日から1年残し、日誌と点検は期間を当てない", () => {
  expect(drivingRecordRetainUntil("alcohol_check", "2027-04-10")).toBe("2028-04-10")
  expect(drivingRecordRetainUntil("driving_log", "2027-04-10")).toBeNull()
  expect(drivingRecordRetainUntil("detector_maintenance", "2027-04-10")).toBeNull()
})

test("確認の記録の保存は2022年4月1日の施行より前の記録に当てない", () => {
  expect(drivingRecordRetainUntil("alcohol_check", "2022-04-01")).toBe("2023-04-01")
  expect(drivingRecordRetainUntil("alcohol_check", "2022-03-31")).toBeNull()
})

test("選任の台数は規則の版として持ち、届出の期限の目安は15日後", () => {
  expect(drivingManagerRuleOn("2027-04-10")).toMatchObject({
    large_passenger_capacity: 11,
    large_passenger_threshold: 1,
    other_threshold: 5,
    motorcycle_weight: 0.5,
    deputy_threshold: 20,
  })
  expect(drivingManagerNoticeDueOn("2027-04-20")).toBe("2027-05-05")
})
