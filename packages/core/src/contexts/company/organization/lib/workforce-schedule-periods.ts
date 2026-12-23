import { type EmployeeProps } from "@open-base/core/company/workforce/domain/values/employee-snapshot.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { type EmploymentStatus } from "@open-base/core/company/employment/lib/employment-status"
import { type OrgAssignmentType } from "@open-base/core/company/workforce/lib/org-assignment-type"
import { type OrgResponsibilityType } from "@open-base/core/company/kernel/lib/org-responsibility-type"
import type {
  EmployeeId,
  EmploymentId,
  OrganizationUnitId,
  PersonnelActionId,
  SystemAccountId,
  WorkforcePeriodId,
} from "@open-base/core/company/kernel/lib/workforce-id"

/** revisionごとに追記される半開有効期間 [startsOn, endsOn)。 */
export type WorkforcePeriodVersion = Readonly<{
  periodId: WorkforcePeriodId
  revision: number
  startsOn: CalendarDate
  endsOn: CalendarDate | null
  isVoid: boolean
  recordedByActionId: PersonnelActionId
  recordedAt: number
}>

type EmploymentPeriod = WorkforcePeriodVersion &
  Readonly<{
    employmentId: EmploymentId
    employeeId: EmployeeId
  }>

type EmploymentStatusPeriod = WorkforcePeriodVersion &
  Readonly<{
    employmentId: EmploymentId
    employeeId: EmployeeId
    status: EmploymentStatus
  }>

export type OrgAssignmentPeriod = WorkforcePeriodVersion &
  Readonly<{
    employmentId: EmploymentId
    employeeId: EmployeeId
    organizationUnitId: OrganizationUnitId
    assignmentType: OrgAssignmentType
    positionTitle: string | null
    managerEmployeeId: EmployeeId | null
  }>

export type OrgResponsibilityPeriod = WorkforcePeriodVersion &
  Readonly<{
    employmentId: EmploymentId
    employeeId: EmployeeId
    organizationUnitId: OrganizationUnitId
    responsibilityType: OrgResponsibilityType
  }>

/** System Accountとの対応はCompanyが所有し、System側からEmployeeを参照しない。 */
export type AccountEmployeeLink = Readonly<{
  accountId: SystemAccountId
  employeeId: EmployeeId
}>

/** 観測開始時点で明示され、雇用期間を推測せず保持する初期Workforce状態。 */
type WorkforceBaselineState = Readonly<{
  asOf: CalendarDate
  status: "PRE_HIRE" | "TERMINATED"
}>

export type WorkforceScheduleProps = Readonly<{
  employee: EmployeeProps
  baselineState?: WorkforceBaselineState
  employments: ReadonlyArray<EmploymentPeriod>
  statuses: ReadonlyArray<EmploymentStatusPeriod>
  assignments: ReadonlyArray<OrgAssignmentPeriod>
  responsibilities: ReadonlyArray<OrgResponsibilityPeriod>
  accountLink: AccountEmployeeLink | null
}>
