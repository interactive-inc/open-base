import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { OrgResponsibilityTypeValue } from "@open-base/core/company/kernel/domain/values/org-responsibility-type.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { WorkforcePeriodId } from "@open-base/core/company/kernel/domain/values/workforce-period-id.value"

/** 組織の単位に対して負う責任の期間。 */
export type ResponsibilityPeriod = Readonly<{
  /** 台帳の責任の割当の記録と、その版。 */
  periodId: WorkforcePeriodId
  revision: number
  employeeId: EmployeeId
  organizationUnitId: OrganizationUnitId
  responsibilityType: OrgResponsibilityTypeValue["type"]
  startsOn: CalendarDate
  endsOn: CalendarDate | null
}>
