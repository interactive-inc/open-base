import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"
import type { EmploymentStatus } from "@open-base/core/company/employment/domain/values/employment-status.value"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"
import type { WorkforcePeriod } from "@open-base/core/company/workforce/domain/values/workforce-period.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

type EmploymentPeriod = WorkforcePeriod &
  Readonly<{ employmentId: EmploymentId; employeeId: EmployeeId }>

type Props = Readonly<{
  employeeId: EmployeeId
  /** 観測を始めた時点で明示した状態。雇用の期間を推測せずに持つ。 */
  baselineState?: Readonly<{ asOf: CalendarDate; status: "PRE_HIRE" | "TERMINATED" }>
  employments: ReadonlyArray<EmploymentPeriod>
  statuses: ReadonlyArray<EmploymentPeriod & Readonly<{ status: EmploymentStatus }>>
  assignments: ReadonlyArray<OrgAssignmentPeriod>
  responsibilities: ReadonlyArray<OrgResponsibilityPeriod>
}>

/** 一人の従業員の雇用、状態、所属、責任の、期間ごとに最新の版。人の氏名や連絡先とSystem Accountは含めない。 */
export class WorkforceScheduleValue {
  readonly employeeId
  readonly baselineState
  readonly employments
  readonly statuses
  readonly assignments
  readonly responsibilities

  constructor(props: Props) {
    this.employeeId = props.employeeId
    this.baselineState = props.baselineState
    this.employments = props.employments
    this.statuses = props.statuses
    this.assignments = props.assignments
    this.responsibilities = props.responsibilities
    Object.freeze(this)
  }

  /** 取り消していない雇用。別の従業員の雇用が混ざっていても返さない。 */
  findEmployment(employmentId: string) {
    return this.employments.find(
      (employment) =>
        !employment.isVoid &&
        employment.employmentId === employmentId &&
        employment.employeeId === this.employeeId,
    )
  }

  /** その日に在籍しているか。休職も在籍に数える。 */
  isActiveAt(date: CalendarDate): boolean {
    return this.statuses.some(
      (status) =>
        !status.isVoid &&
        (status.status === "ACTIVE" || status.status === "ON_LEAVE") &&
        new HalfOpenPeriod(status).containsDate(date),
    )
  }

  /** 状態が変わりうる日。期間の始まりと終わりだけを調べれば、間の日も同じ結果になる。 */
  get boundaryDates(): ReadonlyArray<CalendarDate> {
    return [
      ...this.employments,
      ...this.statuses,
      ...this.assignments,
      ...this.responsibilities,
    ].flatMap((period) => [period.startsOn, ...(period.endsOn === null ? [] : [period.endsOn])])
  }
}
