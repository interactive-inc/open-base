import { activeWorkforcePeriods } from "@open-base/core/company/workforce/domain/policies/active-workforce-periods.policy"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import { periodContainsDate } from "@open-base/core/company/kernel/domain/definitions/period-contains-date.definition"
import type { WorkforceManagerRelation } from "@open-base/core/company/organization/domain/definitions/workforce-manager-relation.definition"
import type { WorkforceLifecycleSchedule } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export function listActiveWorkforceManagerRelations(
  schedules: ReadonlyArray<WorkforceLifecycleSchedule>,
  date: CalendarDate,
): ReadonlyArray<WorkforceManagerRelation> {
  return schedules.flatMap((schedule) =>
    activeWorkforcePeriods(schedule.assignments).flatMap((assignment) =>
      assignment.managerEmployeeId !== null && periodContainsDate(assignment, date)
        ? [{ employeeId: assignment.employeeId, managerEmployeeId: assignment.managerEmployeeId }]
        : [],
    ),
  )
}
