import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { WorkforcePeriodId } from "@open-base/core/company/kernel/domain/values/workforce-period-id.value"

/** 組織の単位への所属の期間。主務は同じ日に一つだけ、兼務はいくつでも持てる。 */
export type AssignmentPeriod = Readonly<{
  /** 台帳の所属の記録と、その版。 */
  periodId: WorkforcePeriodId
  revision: number
  employeeId: EmployeeId
  employmentId: EmploymentId
  organizationUnitId: OrganizationUnitId
  assignmentType: "PRIMARY" | "CONCURRENT"
  positionTitle: string | null
  startsOn: CalendarDate
  endsOn: CalendarDate | null
}>
