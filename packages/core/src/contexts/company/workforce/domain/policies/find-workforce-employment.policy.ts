import { activeWorkforcePeriods } from "@open-base/core/company/workforce/domain/policies/active-workforce-periods.policy"
import type {
  EmploymentPeriod,
  WorkforceLifecycleSchedule,
} from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export function findWorkforceEmployment(
  schedule: WorkforceLifecycleSchedule,
  employmentId: string,
): EmploymentPeriod | undefined {
  return activeWorkforcePeriods(schedule.employments).find(
    (employment) =>
      employment.employmentId === employmentId && employment.employeeId === schedule.employeeId,
  )
}
