import { WorkforceStateResolutionError } from "@open-base/core/company/workforce/domain/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"
import type { WorkforcePeriod } from "@open-base/core/company/workforce/domain/values/workforce-period.value"
import type { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmploymentStatus } from "@open-base/core/company/employment/domain/values/employment-status.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"

type Props = Readonly<{
  employeeId: EmployeeId
  asOf: CalendarDate
  status: EmploymentStatus
  employmentId: EmploymentId | null
  primaryAssignment: OrgAssignmentPeriod | null
  concurrentAssignments: ReadonlyArray<OrgAssignmentPeriod>
  responsibilities: ReadonlyArray<OrgResponsibilityPeriod>
}>

/** 一人のEmployeeについて、同一基準日時点で確定したWorkforce状態。 */
export class WorkforceStateValue {
  readonly employeeId: EmployeeId
  readonly asOf: CalendarDate
  readonly status: EmploymentStatus
  readonly employmentId: EmploymentId | null
  readonly primaryAssignment: OrgAssignmentPeriod | null
  readonly concurrentAssignments: ReadonlyArray<OrgAssignmentPeriod>
  readonly responsibilities: ReadonlyArray<OrgResponsibilityPeriod>

  private static freezePeriod<TPeriod extends object>(period: TPeriod): Readonly<TPeriod> {
    return Object.freeze({ ...period })
  }

  constructor(props: Props) {
    this.employeeId = props.employeeId
    this.asOf = props.asOf
    this.status = props.status
    this.employmentId = props.employmentId

    this.primaryAssignment =
      props.primaryAssignment === null
        ? null
        : WorkforceStateValue.freezePeriod(props.primaryAssignment)

    this.concurrentAssignments = Object.freeze(
      props.concurrentAssignments.map((period) => WorkforceStateValue.freezePeriod(period)),
    )

    this.responsibilities = Object.freeze(
      props.responsibilities.map((period) => WorkforceStateValue.freezePeriod(period)),
    )

    Object.freeze(this)
  }

  /** 正規化済みscheduleから、半開区間の基準日時点状態を決定的に解決する。 */
  static resolve(
    schedule: WorkforceScheduleValue,
    asOf: CalendarDate,
  ): WorkforceStateValue | WorkforceStateResolutionError {
    const employments = schedule.employments.filter((period) => !period.isVoid)

    const currentEmployments = employments.filter((period) =>
      new HalfOpenPeriod(period).containsDate(asOf),
    )

    if (currentEmployments.length > 1) {
      return new WorkforceStateResolutionError("employment_state_ambiguous")
    }

    const employment = currentEmployments[0]

    if (employment === undefined) {
      const baselineStatus =
        schedule.baselineState !== undefined && schedule.baselineState.asOf <= asOf
          ? schedule.baselineState.status
          : null

      return new WorkforceStateValue({
        employeeId: schedule.employeeId,
        asOf,
        status:
          baselineStatus ??
          (employments.some((period) => period.startsOn <= asOf) ? "TERMINATED" : "PRE_HIRE"),
        employmentId: null,
        primaryAssignment: null,
        concurrentAssignments: [],
        responsibilities: [],
      })
    }

    const statuses = schedule.statuses.filter(
      (period) =>
        !period.isVoid &&
        period.employmentId === employment.employmentId &&
        new HalfOpenPeriod(period).containsDate(asOf),
    )

    if (statuses.length === 0) {
      return new WorkforceStateResolutionError("status_state_missing")
    }

    if (statuses.length > 1) {
      return new WorkforceStateResolutionError("status_state_ambiguous")
    }

    const assignments = schedule.assignments
      .filter(
        (period) =>
          !period.isVoid &&
          period.employmentId === employment.employmentId &&
          new HalfOpenPeriod(period).containsDate(asOf),
      )
      .sort(WorkforceStateValue.comparePeriods)

    const primaryAssignments = assignments.filter(
      (assignment) => assignment.assignmentType === "PRIMARY",
    )

    if (primaryAssignments.length > 1) {
      return new WorkforceStateResolutionError("primary_assignment_state_ambiguous")
    }

    return new WorkforceStateValue({
      employeeId: schedule.employeeId,
      asOf,
      status: statuses[0]!.status,
      employmentId: employment.employmentId,
      primaryAssignment: primaryAssignments[0] ?? null,
      concurrentAssignments: assignments.filter(
        (assignment) => assignment.assignmentType === "CONCURRENT",
      ),
      responsibilities: schedule.responsibilities
        .filter(
          (period) =>
            !period.isVoid &&
            period.employmentId === employment.employmentId &&
            new HalfOpenPeriod(period).containsDate(asOf),
        )
        .sort(WorkforceStateValue.comparePeriods),
    })
  }

  /** 組織上の判断に加われる状態か。休職中も在籍に数える。 */
  get isEligible(): boolean {
    return this.employmentId !== null && (this.status === "ACTIVE" || this.status === "ON_LEAVE")
  }

  /** 主務を先頭にした全ての所属。 */
  get assignments(): ReadonlyArray<OrgAssignmentPeriod> {
    return [
      ...(this.primaryAssignment === null ? [] : [this.primaryAssignment]),
      ...this.concurrentAssignments,
    ]
  }

  private static comparePeriods(this: void, left: WorkforcePeriod, right: WorkforcePeriod): number {
    return (
      left.startsOn.localeCompare(right.startsOn) || left.periodId.localeCompare(right.periodId)
    )
  }
}
