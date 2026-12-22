import { expect, test } from "vitest"
import { DrivingManagerRule } from "@open-base/core/safety/driving/lib/manager/driving-manager.rule"

test("選任の台数は規則の版として持ち、届出の期限の目安は15日後", () => {
  expect(DrivingManagerRule.drivingManagerRuleOn("2027-04-10")).toMatchObject({
    large_passenger_capacity: 11,
    large_passenger_threshold: 1,
    other_threshold: 5,
    motorcycle_weight: 0.5,
    deputy_threshold: 20,
  })
  expect(DrivingManagerRule.drivingManagerNoticeDueOn("2027-04-20")).toBe("2027-05-05")
})
