import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { WorkforcePeriodId } from "@open-base/core/company/kernel/domain/values/workforce-period-id.value"

/** 基準日の上長関係と、それを記録した所属の版か指揮命令の版。二つの出どころを混同しない。 */
export type ManagementRelation = Readonly<{
  employeeId: EmployeeId
  managerEmployeeId: EmployeeId
  organizationUnitId: OrganizationUnitId
  asOf: CalendarDate
}> &
  (
    | Readonly<{ assignmentPeriodId: WorkforcePeriodId; assignmentRevision: number }>
    | Readonly<{ reportingRelationId: string; reportingRelationRevision: number }>
  )
