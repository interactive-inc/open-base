import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { OrgResponsibilityTypeValue } from "@open-base/core/company/kernel/domain/values/org-responsibility-type.value"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { WorkforceInvariantViolationValue } from "@open-base/core/company/organization/domain/values/workforce-invariant-violation.value"
import type { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"
import { WorkforcePeriodVersionValue } from "@open-base/core/company/workforce/domain/values/workforce-period-version.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { WorkforcePeriod } from "@open-base/core/company/workforce/domain/values/workforce-period.value"

type Props = Readonly<{
  schedule: WorkforceScheduleValue
  organizationUnitPeriods: ReadonlyArray<OrganizationUnitPeriodValue>
}>

type Period = WorkforcePeriod & Readonly<{ employeeId: string }>

/** 一人の従業員の履歴と、所属先の組織単位の期間を突き合わせたもの。 */
export class WorkforceScheduleConsistencyValue {
  private readonly schedule: WorkforceScheduleValue
  private readonly organizationUnitPeriods: ReadonlyArray<OrganizationUnitPeriodValue>

  constructor(props: Props) {
    this.schedule = props.schedule
    this.organizationUnitPeriods = props.organizationUnitPeriods
    Object.freeze(this)
  }

  /** 最初に見つかった食い違い。後の検査は前の検査を通った期間だけを前提にする。 */
  get violation(): WorkforceInvariantViolationValue | null {
    return (
      this.ownerViolation ??
      this.periodViolation ??
      this.employmentViolation ??
      this.assignmentViolation ??
      this.responsibilityViolation
    )
  }

  private get periods(): ReadonlyArray<Period> {
    return [
      ...this.schedule.employments,
      ...this.schedule.statuses,
      ...this.schedule.assignments,
      ...this.schedule.responsibilities,
    ]
  }

  private get ownerViolation(): WorkforceInvariantViolationValue | null {
    if (this.periods.some((period) => period.employeeId !== this.schedule.employeeId)) {
      return new WorkforceInvariantViolationValue({
        code: "employee_mismatch",
        message: "period belongs to another employee",
      })
    }

    return null
  }

  private get periodViolation(): WorkforceInvariantViolationValue | null {
    if (
      this.schedule.baselineState !== undefined &&
      (!CalendarDateValue.isValid(this.schedule.baselineState.asOf) ||
        (this.schedule.baselineState.status !== "PRE_HIRE" &&
          this.schedule.baselineState.status !== "TERMINATED"))
    ) {
      return new WorkforceInvariantViolationValue({
        code: "invalid_period",
        message: "workforce baseline state is not canonical",
      })
    }

    const periodIds = new Set<string>()

    for (const period of this.periods) {
      if (!new WorkforcePeriodVersionValue(period).isCanonical) {
        return new WorkforceInvariantViolationValue({
          code: "invalid_period",
          message: "period version is not canonical",
        })
      }

      if (periodIds.has(period.periodId)) {
        return new WorkforceInvariantViolationValue({
          code: "duplicate_period",
          message: "schedule contains more than one latest period version",
        })
      }

      periodIds.add(period.periodId)
    }

    return null
  }

  private get employmentViolation(): WorkforceInvariantViolationValue | null {
    const employments = this.schedule.employments.filter((period) => !period.isVoid)

    if (HalfOpenPeriod.haveOverlap(employments)) {
      return new WorkforceInvariantViolationValue({
        code: "employment_overlap",
        message: "employment periods overlap",
      })
    }

    const statuses = this.schedule.statuses.filter((period) => !period.isVoid)

    for (const status of statuses) {
      const employment = this.schedule.findEmployment(status.employmentId)

      if (employment === undefined || !new HalfOpenPeriod(employment).contains(status)) {
        return new WorkforceInvariantViolationValue({
          code: "status_outside_employment",
          message: "status is outside its employment",
        })
      }
    }

    for (const employment of employments) {
      const covering = statuses
        .filter((status) => status.employmentId === employment.employmentId)
        .sort((left, right) => left.startsOn.localeCompare(right.startsOn))

      if (
        covering.length === 0 ||
        covering[0]?.startsOn !== employment.startsOn ||
        covering.at(-1)?.endsOn !== employment.endsOn
      ) {
        return new WorkforceInvariantViolationValue({
          code: "status_gap_or_overlap",
          message: "statuses do not cover the employment",
        })
      }

      if (covering.slice(1).some((status, index) => covering[index]?.endsOn !== status.startsOn)) {
        return new WorkforceInvariantViolationValue({
          code: "status_gap_or_overlap",
          message: "statuses contain a gap or overlap",
        })
      }
    }

    return null
  }

  private get assignmentViolation(): WorkforceInvariantViolationValue | null {
    const assignments = this.schedule.assignments.filter((period) => !period.isVoid)

    for (const assignment of assignments) {
      const employment = this.schedule.findEmployment(assignment.employmentId)

      if (employment === undefined || !new HalfOpenPeriod(employment).contains(assignment)) {
        return new WorkforceInvariantViolationValue({
          code: "assignment_outside_employment",
          message: "assignment is outside its employment",
        })
      }

      if (!this.isUnitActiveThroughout(assignment)) {
        return new WorkforceInvariantViolationValue({
          code: "inactive_organization_unit",
          message: "assignment uses an inactive organization unit",
        })
      }

      if (assignment.managerEmployeeId === assignment.employeeId) {
        return new WorkforceInvariantViolationValue({
          code: "self_manager",
          message: "employee cannot manage itself",
        })
      }
    }

    if (
      HalfOpenPeriod.haveOverlap(
        assignments.filter((assignment) => assignment.assignmentType === "PRIMARY"),
      )
    ) {
      return new WorkforceInvariantViolationValue({
        code: "primary_assignment_overlap",
        message: "primary assignments overlap",
      })
    }

    for (const assignment of assignments) {
      if (
        assignments.some(
          (candidate) =>
            candidate.periodId !== assignment.periodId &&
            candidate.organizationUnitId === assignment.organizationUnitId &&
            candidate.assignmentType === assignment.assignmentType &&
            new HalfOpenPeriod(candidate).overlaps(assignment),
        )
      ) {
        return new WorkforceInvariantViolationValue({
          code: "assignment_overlap",
          message: "equivalent assignments overlap",
        })
      }
    }

    return null
  }

  private get responsibilityViolation(): WorkforceInvariantViolationValue | null {
    const responsibilities = this.schedule.responsibilities.filter((period) => !period.isVoid)

    for (const responsibility of responsibilities) {
      if (!OrgResponsibilityTypeValue.isValid(responsibility.responsibilityType)) {
        return new WorkforceInvariantViolationValue({
          code: "invalid_responsibility",
          message: "responsibility type is not canonical",
        })
      }

      if (!this.isUnitActiveThroughout(responsibility)) {
        return new WorkforceInvariantViolationValue({
          code: "inactive_organization_unit",
          message: "responsibility uses an inactive organization unit",
        })
      }

      if (
        !this.schedule.employments.some(
          (period) =>
            !period.isVoid &&
            period.employmentId === responsibility.employmentId &&
            new HalfOpenPeriod(period).contains(responsibility),
        )
      ) {
        return new WorkforceInvariantViolationValue({
          code: "responsibility_outside_employment",
          message: "responsibility holder is not employed for the full period",
        })
      }

      if (
        !new HalfOpenPeriod(responsibility).isCoveredBy(
          this.schedule.assignments.filter(
            (period) =>
              !period.isVoid &&
              period.employmentId === responsibility.employmentId &&
              period.organizationUnitId === responsibility.organizationUnitId,
          ),
        )
      ) {
        return new WorkforceInvariantViolationValue({
          code: "responsibility_without_assignment",
          message: "responsibility holder is not assigned to the organization unit",
        })
      }
    }

    for (const responsibility of responsibilities) {
      if (
        responsibilities.some(
          (candidate) =>
            candidate.periodId !== responsibility.periodId &&
            candidate.organizationUnitId === responsibility.organizationUnitId &&
            candidate.responsibilityType === responsibility.responsibilityType &&
            new HalfOpenPeriod(candidate).overlaps(responsibility),
        )
      ) {
        return new WorkforceInvariantViolationValue({
          code: "responsibility_overlap",
          message: "equivalent responsibilities overlap",
        })
      }
    }

    return null
  }

  private isUnitActiveThroughout(
    period: WorkforcePeriod & Readonly<{ organizationUnitId: string }>,
  ): boolean {
    return new HalfOpenPeriod(period).isCoveredBy(
      this.organizationUnitPeriods.filter(
        (unit) => !unit.isVoid && unit.organizationUnitId === period.organizationUnitId,
      ),
    )
  }
}
