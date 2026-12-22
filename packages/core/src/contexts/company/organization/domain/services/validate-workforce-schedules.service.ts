import type {
  ValidateWorkforceSchedulesProps,
  WorkforceInvariantViolation,
} from "@open-base/core/company/organization/lib/workforce-invariant"
import { WorkforceInvariantViolationValue } from "@open-base/core/company/organization/domain/values/workforce-invariant-violation.value"
import { workforceLifecycle } from "@open-base/core/company/organization/lib/workforce-lifecycle"

export class ValidateWorkforceSchedulesService {
  validate(props: ValidateWorkforceSchedulesProps): WorkforceInvariantViolation | null {
    const accountIds = new Set<string>()

    for (const schedule of props.schedules) {
      if (schedule.accountLink !== null) {
        if (accountIds.has(schedule.accountLink.accountId)) {
          return new WorkforceInvariantViolationValue({
            code: "duplicate_account_link",
            message: "system account is linked more than once",
          })
        }

        accountIds.add(schedule.accountLink.accountId)
      }

      const employeeError = workforceLifecycle.validateWorkforceEmployee(schedule)

      if (employeeError !== null) {
        return employeeError
      }
    }

    return workforceLifecycle.validateWorkforceLifecycleSchedules({
      schedules: props.schedules.map((schedule) => ({
        employeeId: schedule.employee.id,
        employments: schedule.employments,
        statuses: schedule.statuses,
        assignments: schedule.assignments,
        responsibilities: schedule.responsibilities,
      })),
      organizationUnitPeriods: props.organizationUnitPeriods,
    })
  }
}
