import { activeWorkforcePeriods } from "@/contexts/company/workforce/domain/policies/active-workforce-periods.policy"
import type { CalendarDate } from "@/contexts/company/kernel/domain/definitions/calendar-date.definition"
import { periodContainsDate } from "@/contexts/company/kernel/domain/definitions/period-contains-date.definition"
import type { WorkforceManagerRelation } from "@/contexts/company/organization/domain/definitions/workforce-manager-relation.definition"
import type { WorkforceLifecycleSchedule } from "@/contexts/company/workforce/domain/definitions/workforce-schedule.definition"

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
