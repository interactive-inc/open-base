import { expect, test } from "vitest"
import { PlanScheduleValue } from "@open-base/core/delivery/plan/domain/values/plan-schedule.value"

test("当初の予定から後ろへのずれを正、前へのずれを負の日数で返す", () => {
  expect(
    new PlanScheduleValue({ starts_on: "2027-03-28", ends_on: "2027-05-10" }).varianceFrom(
      new PlanScheduleValue({ starts_on: "2027-03-30", ends_on: "2027-04-30" }),
    ),
  ).toEqual({ start_variance_days: -2, end_variance_days: 10 })
  expect(
    new PlanScheduleValue({ starts_on: "2028-03-01", ends_on: "2028-03-01" }).varianceFrom(
      new PlanScheduleValue({ starts_on: "2028-02-28", ends_on: "2028-02-28" }),
    ),
  ).toEqual({ start_variance_days: 2, end_variance_days: 2 })
})
