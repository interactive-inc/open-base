import { expect, test } from "vitest"
import { PlanScheduleVarianceService } from "@open-base/core/work/plan/domain/services/plan-schedule-variance.service"

const planScheduleVarianceService = new PlanScheduleVarianceService()

test("当初の予定から後ろへのずれを正、前へのずれを負の日数で返す", () => {
  expect(
    planScheduleVarianceService.comparePlanSchedule(
      { starts_on: "2027-03-30", ends_on: "2027-04-30" },
      { starts_on: "2027-03-28", ends_on: "2027-05-10" },
    ),
  ).toEqual({ start_variance_days: -2, end_variance_days: 10 })
  expect(
    planScheduleVarianceService.comparePlanSchedule(
      { starts_on: "2028-02-28", ends_on: "2028-02-28" },
      { starts_on: "2028-03-01", ends_on: "2028-03-01" },
    ),
  ).toEqual({ start_variance_days: 2, end_variance_days: 2 })
})
