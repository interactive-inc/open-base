import { workforcePeriod } from "@open-base/core/company/workforce/lib/workforce-period"
import { WorkforceStateResolutionError } from "@open-base/core/company/workforce/domain/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type {
  OrgAssignmentPeriod,
  OrgResponsibilityPeriod,
  WorkforceLifecycleSchedule,
} from "@open-base/core/company/workforce/lib/workforce-schedule"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmploymentStatus } from "@open-base/core/company/employment/lib/employment-status"
import type { EmployeeId, EmploymentId } from "@open-base/core/company/kernel/lib/workforce-id"

export type WorkforceStateProps = Readonly<{
  employeeId: EmployeeId
  asOf: CalendarDate
  status: EmploymentStatus
  employmentId: EmploymentId | null
  primaryAssignment: OrgAssignmentPeriod | null
  concurrentAssignments: ReadonlyArray<OrgAssignmentPeriod>
  responsibilities: ReadonlyArray<OrgResponsibilityPeriod>
}>
type Props = WorkforceStateProps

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

  private constructor(props: Props) {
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
    schedule: WorkforceLifecycleSchedule,
    asOf: CalendarDate,
  ): WorkforceStateProps | WorkforceStateResolutionError {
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
      .sort(workforcePeriod.compareWorkforcePeriods)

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
        .sort(workforcePeriod.compareWorkforcePeriods),
    })
  }

  static isEligible(state: WorkforceStateProps | undefined): state is WorkforceStateProps {
    return (
      state !== undefined &&
      state.employmentId !== null &&
      (state.status === "ACTIVE" || state.status === "ON_LEAVE")
    )
  }

  static assignments(state: WorkforceStateProps): ReadonlyArray<OrgAssignmentPeriod> {
    return [
      ...(state.primaryAssignment === null ? [] : [state.primaryAssignment]),
      ...state.concurrentAssignments,
    ]
  }
}
