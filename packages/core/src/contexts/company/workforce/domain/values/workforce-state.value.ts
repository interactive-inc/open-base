import { workforcePeriod } from "@open-base/core/company/workforce/lib/workforce-period"
import { WorkforceStateResolutionError } from "@open-base/core/company/workforce/domain/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type {
  OrgAssignmentPeriod,
  OrgResponsibilityPeriod,
  WorkforcePeriodVersion,
  WorkforceLifecycleSchedule,
} from "@open-base/core/company/workforce/lib/workforce-schedule"
import { InvalidWorkforceStateError } from "@open-base/core/company/workforce/domain/errors"
import { isValidOrgResponsibilityType } from "@open-base/core/company/kernel/lib/org-responsibility-type"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import {
  type EmploymentStatus,
  employmentStatuses,
} from "@open-base/core/company/employment/lib/employment-status"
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

  private static isCanonicalPeriod(period: WorkforcePeriodVersion, asOf: CalendarDate): boolean {
    return (
      Number.isSafeInteger(period.revision) &&
      period.revision >= 1 &&
      Number.isSafeInteger(period.recordedAt) &&
      period.recordedAt >= 0 &&
      CalendarDateValue.isValid(period.startsOn) &&
      (period.endsOn === null ||
        (CalendarDateValue.isValid(period.endsOn) && period.startsOn < period.endsOn)) &&
      !period.isVoid &&
      new HalfOpenPeriod(period).containsDate(asOf)
    )
  }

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

  static restore(props: WorkforceStateProps): WorkforceStateValue | InvalidWorkforceStateError {
    if (!CalendarDateValue.isValid(props.asOf) || !employmentStatuses.includes(props.status)) {
      return new InvalidWorkforceStateError()
    }

    const assignments = [
      ...(props.primaryAssignment === null ? [] : [props.primaryAssignment]),
      ...props.concurrentAssignments,
    ]

    if (props.employmentId === null) {
      return assignments.length === 0 && props.responsibilities.length === 0
        ? new WorkforceStateValue(props)
        : new InvalidWorkforceStateError()
    }

    const periodIds = new Set<string>()

    for (const assignment of assignments) {
      if (
        assignment.employeeId !== props.employeeId ||
        assignment.employmentId !== props.employmentId ||
        !WorkforceStateValue.isCanonicalPeriod(assignment, props.asOf) ||
        (assignment === props.primaryAssignment
          ? assignment.assignmentType !== "PRIMARY"
          : assignment.assignmentType !== "CONCURRENT") ||
        periodIds.has(assignment.periodId)
      ) {
        return new InvalidWorkforceStateError()
      }

      periodIds.add(assignment.periodId)
    }

    for (const responsibility of props.responsibilities) {
      if (
        responsibility.employeeId !== props.employeeId ||
        responsibility.employmentId !== props.employmentId ||
        !WorkforceStateValue.isCanonicalPeriod(responsibility, props.asOf) ||
        !isValidOrgResponsibilityType(responsibility.responsibilityType) ||
        !assignments.some(
          (assignment) => assignment.organizationUnitId === responsibility.organizationUnitId,
        ) ||
        periodIds.has(responsibility.periodId)
      ) {
        return new InvalidWorkforceStateError()
      }

      periodIds.add(responsibility.periodId)
    }

    return new WorkforceStateValue(props)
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

  get assignments(): ReadonlyArray<OrgAssignmentPeriod> {
    return Object.freeze(WorkforceStateValue.assignments(this))
  }

  get isEligible(): boolean {
    return WorkforceStateValue.isEligible(this)
  }
}
