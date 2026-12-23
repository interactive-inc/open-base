import type { OrganizationChangeSet } from "@open-base/core/company/organization/domain/values/organization-change.value"
import { OrganizationChangeValidationError } from "@open-base/core/company/organization/domain/errors"
import { ReplaceOrganizationChangePeriodsService } from "@open-base/core/company/organization/domain/services/replace-organization-change-periods.service"
import type { WorkforceSchedule } from "@open-base/core/company/workforce/lib/workforce-schedule"

export function applyOrganizationWorkforceChanges(
  schedules: ReadonlyArray<WorkforceSchedule>,
  change: OrganizationChangeSet,
): ReadonlyArray<WorkforceSchedule> | OrganizationChangeValidationError {
  const knownEmployeeIds = new Set(schedules.map((schedule) => schedule.employee.id))
  for (const period of [...change.assignments, ...change.responsibilities]) {
    if (!knownEmployeeIds.has(period.employeeId)) {
      return new OrganizationChangeValidationError("unknown_employee")
    }
  }

  const result: WorkforceSchedule[] = []
  for (const schedule of schedules) {
    const assignments = new ReplaceOrganizationChangePeriodsService().replace(
      schedule.assignments,
      change.assignments.filter((period) => period.employeeId === schedule.employee.id),
    )
    if (assignments instanceof OrganizationChangeValidationError) {
      return assignments
    }
    const responsibilities = new ReplaceOrganizationChangePeriodsService().replace(
      schedule.responsibilities,
      change.responsibilities.filter((period) => period.employeeId === schedule.employee.id),
    )
    if (responsibilities instanceof OrganizationChangeValidationError) {
      return responsibilities
    }
    result.push({ ...schedule, assignments, responsibilities })
  }
  return result
}
