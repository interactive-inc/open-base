import {
  type CalendarDate,
  CalendarDateValue,
} from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { type EmploymentStatus } from "@open-base/core/company/employment/lib/employment-status"
import { type OrgAssignmentType } from "@open-base/core/company/workforce/lib/org-assignment-type"
import { type OrgResponsibilityType } from "@open-base/core/company/kernel/lib/org-responsibility-type"
import {
  type EmployeeId,
  type EmploymentId,
  type OrganizationUnitId,
  type PersonnelActionId,
  type SystemAccountId,
  type WorkforcePeriodId,
} from "@open-base/core/company/kernel/lib/workforce-id"
import {
  type LifecyclePeriodBase,
  type LifecycleSchedule,
} from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import { workforceResponsibilityType } from "@open-base/core/company/workforce/lib/workforce-responsibility-type"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"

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

export type Employee = Readonly<{
  id: EmployeeId
  officialName: string
  employeeCode: string | null
  email: string | null
  phone: string | null
}>

export type EmploymentPeriod = WorkforcePeriodVersion &
  Readonly<{
    employmentId: EmploymentId
    employeeId: EmployeeId
  }>

export type EmploymentStatusPeriod = WorkforcePeriodVersion &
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
export type WorkforceBaselineState = Readonly<{
  asOf: CalendarDate
  status: "PRE_HIRE" | "TERMINATED"
}>

/** Employee profileやSystem Accountに依存しない、雇用ライフサイクルの正規化済みschedule。 */
export type WorkforceLifecycleSchedule = Readonly<{
  employeeId: EmployeeId
  baselineState?: WorkforceBaselineState
  employments: ReadonlyArray<EmploymentPeriod>
  statuses: ReadonlyArray<EmploymentStatusPeriod>
  assignments: ReadonlyArray<OrgAssignmentPeriod>
  responsibilities: ReadonlyArray<OrgResponsibilityPeriod>
}>

/** 1 Employeeの最新revisionだけを並べた正規化済みschedule。 */
export type WorkforceSchedule = Readonly<{
  employee: Employee
  baselineState?: WorkforceBaselineState
  employments: ReadonlyArray<EmploymentPeriod>
  statuses: ReadonlyArray<EmploymentStatusPeriod>
  assignments: ReadonlyArray<OrgAssignmentPeriod>
  responsibilities: ReadonlyArray<OrgResponsibilityPeriod>
  accountLink: AccountEmployeeLink | null
}>

/**
 * periodId ごとに最新リビジョンだけを残し、void を除いて開始日・periodId 順に並べる。
 */
function latestVisibleWorkforcePeriods<T extends LifecyclePeriodBase>(
  periods: ReadonlyArray<T>,
): ReadonlyArray<T> {
  const latest = new Map<string, T>()

  for (const period of periods) {
    const current = latest.get(period.periodId)

    if (current === undefined || period.revision > current.revision) {
      latest.set(period.periodId, period)
    }
  }

  return [...latest.values()]
    .filter((period) => !period.isVoid)
    .sort(
      (left, right) =>
        left.startsOn.localeCompare(right.startsOn) || left.periodId.localeCompare(right.periodId),
    )
}

/**
 * 各系列を最新リビジョン・void 除去・決定的な順序に正規化する。
 */
function normalizeWorkforceSchedule(schedule: LifecycleSchedule): LifecycleSchedule {
  return {
    employments: latestVisibleWorkforcePeriods(schedule.employments),
    statuses: latestVisibleWorkforcePeriods(schedule.statuses),
    assignments: latestVisibleWorkforcePeriods(schedule.assignments),
    responsibilities: latestVisibleWorkforcePeriods(schedule.responsibilities),
  }
}

function periodVersion(period: LifecyclePeriodBase): WorkforcePeriodVersion {
  return {
    periodId: restoreOpaqueWorkforceId("period", period.periodId),
    revision: period.revision,
    startsOn: CalendarDateValue.restore(period.startsOn),
    endsOn: period.endsOn === null ? null : CalendarDateValue.restore(period.endsOn),
    isVoid: period.isVoid,
    recordedByActionId: restoreOpaqueWorkforceId("personnel_action", period.recordedByActionId),
    recordedAt: period.recordedAt,
  }
}

/** Companyの人事発令scheduleを、組織検証用Workforce scheduleへ正規化する。 */
function workforceScheduleFromLifecycle(
  schedules: ReadonlyArray<LifecycleSchedule>,
): ReadonlyArray<WorkforceLifecycleSchedule> {
  return schedules.flatMap((source) => {
    const schedule = normalizeWorkforceSchedule(source)
    const employeeIds = new Set([
      ...schedule.employments.map((period) => period.employeeId),
      ...schedule.statuses.map((period) => period.employeeId),
      ...schedule.assignments.map((period) => period.employeeId),
      ...schedule.responsibilities.map((period) => period.employeeId),
    ])

    return [...employeeIds]
      .sort((left, right) => left.localeCompare(right))
      .map((sourceEmployeeId) => {
        const employments = schedule.employments.filter(
          (period) => period.employeeId === sourceEmployeeId,
        )

        return {
          employeeId: sourceEmployeeId,
          employments: employments.map((period) => ({
            ...periodVersion(period),
            employmentId: period.employmentId,
            employeeId: sourceEmployeeId,
          })),
          statuses: schedule.statuses
            .filter((period) => period.employeeId === sourceEmployeeId)
            .map((period) => ({
              ...periodVersion(period),
              employmentId: period.employmentPeriodId,
              employeeId: sourceEmployeeId,
              status: period.status === "active" ? ("ACTIVE" as const) : ("ON_LEAVE" as const),
            })),
          assignments: schedule.assignments
            .filter((period) => period.employeeId === sourceEmployeeId)
            .map((period) => ({
              ...periodVersion(period),
              employmentId: period.employmentPeriodId,
              employeeId: sourceEmployeeId,
              organizationUnitId: period.organizationUnitId,
              assignmentType:
                period.assignmentType === "primary"
                  ? ("PRIMARY" as const)
                  : ("CONCURRENT" as const),
              positionTitle: period.positionTitle,
              managerEmployeeId:
                period.managerEmployeeId === null ? null : period.managerEmployeeId,
            })),
          responsibilities: schedule.responsibilities
            .filter((period) => period.employeeId === sourceEmployeeId)
            .map((period) => {
              return {
                ...periodVersion(period),
                employmentId: period.employmentId,
                employeeId: sourceEmployeeId,
                organizationUnitId: period.organizationUnitId,
                responsibilityType: workforceResponsibilityType.parseWorkforceResponsibilityType(
                  period.responsibilityType,
                ),
              }
            }),
        }
      })
  })
}

export const workforceSchedule = Object.freeze({
  latestVisibleWorkforcePeriods,
  normalizeWorkforceSchedule,
  workforceScheduleFromLifecycle,
})
