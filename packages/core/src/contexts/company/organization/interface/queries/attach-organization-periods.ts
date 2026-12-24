import { groupBy } from "@open-base/core/lib/utils"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { OrgResponsibilityTypeValue } from "@open-base/core/company/kernel/domain/values/org-responsibility-type.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { InvalidOrganizationPeriodProjectionError } from "@open-base/core/company/organization/domain/errors"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"
import { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"

type PeriodRow = Readonly<{
  periodId: string
  revision: number
  employmentId: string
  employeeId: string
  organizationUnitId: string
  startsOn: string
  endsOn: string | null
  /** D1は真偽値を 0 か 1 で返す。 */
  isVoid: number
  recordedByActionId: string
  recordedAt: number | Date
}>

type AssignmentRow = PeriodRow &
  Readonly<{
    assignmentType: string
    positionTitle: string | null
    managerEmployeeId: string | null
  }>

type ResponsibilityRow = PeriodRow & Readonly<{ responsibilityType: string }>

type Props = Readonly<{
  schedules: ReadonlyArray<WorkforceScheduleValue>
  assignmentRows: ReadonlyArray<AssignmentRow>
  responsibilityRows: ReadonlyArray<ResponsibilityRow>
}>

/** 組織の期間ごとの最新の版を、従業員ごとの履歴に合成する。 */
export class AttachOrganizationPeriods {
  execute(props: Props): ReadonlyArray<WorkforceScheduleValue> {
    const assignments = this.latestOf(props.assignmentRows).map((row) => this.toAssignment(row))

    const responsibilities = this.latestOf(props.responsibilityRows).map((row) =>
      this.toResponsibility(row),
    )

    const knownEmployees = new Set(props.schedules.map((schedule) => schedule.employeeId))

    if (
      [...assignments, ...responsibilities].some((period) => !knownEmployees.has(period.employeeId))
    ) {
      throw new InvalidOrganizationPeriodProjectionError()
    }

    const assignmentsByEmployee = groupBy(assignments, (period) => period.employeeId)
    const responsibilitiesByEmployee = groupBy(responsibilities, (period) => period.employeeId)

    return props.schedules.map(
      (schedule) =>
        new WorkforceScheduleValue({
          employeeId: schedule.employeeId,
          baselineState: schedule.baselineState,
          employments: schedule.employments,
          statuses: schedule.statuses,
          assignments: assignmentsByEmployee.get(schedule.employeeId) ?? [],
          responsibilities: responsibilitiesByEmployee.get(schedule.employeeId) ?? [],
        }),
    )
  }

  /** 期間ごとに最新の版だけを残し、開始日と期間の識別子の順に並べる。取り消した版も残す。 */
  private latestOf<TRow extends PeriodRow>(rows: ReadonlyArray<TRow>): ReadonlyArray<TRow> {
    const latest = new Map<string, TRow>()

    for (const row of rows) {
      const current = latest.get(row.periodId)

      if (current === undefined || current.revision < row.revision) {
        latest.set(row.periodId, row)
      }
    }

    return [...latest.values()].sort(
      (left, right) =>
        left.startsOn.localeCompare(right.startsOn) || left.periodId.localeCompare(right.periodId),
    )
  }

  private toAssignment(row: AssignmentRow): OrgAssignmentPeriod {
    if (row.assignmentType !== "PRIMARY" && row.assignmentType !== "CONCURRENT") {
      throw new InvalidOrganizationPeriodProjectionError()
    }

    return {
      ...this.toPeriod(row),
      assignmentType: row.assignmentType,
      positionTitle: row.positionTitle,
      managerEmployeeId:
        row.managerEmployeeId === null
          ? null
          : WorkforceIdValue.restoreOpaque("employee", row.managerEmployeeId),
    }
  }

  private toResponsibility(row: ResponsibilityRow): OrgResponsibilityPeriod {
    if (!OrgResponsibilityTypeValue.isValid(row.responsibilityType)) {
      throw new InvalidOrganizationPeriodProjectionError()
    }

    return { ...this.toPeriod(row), responsibilityType: row.responsibilityType }
  }

  private toPeriod(row: PeriodRow) {
    return {
      periodId: WorkforceIdValue.restoreOpaque("period", row.periodId),
      revision: row.revision,
      employmentId: WorkforceIdValue.restoreOpaque("employment", row.employmentId),
      employeeId: WorkforceIdValue.restoreOpaque("employee", row.employeeId),
      organizationUnitId: WorkforceIdValue.restoreOpaque(
        "organization_unit",
        row.organizationUnitId,
      ),
      startsOn: CalendarDateValue.restore(row.startsOn),
      endsOn: row.endsOn === null ? null : CalendarDateValue.restore(row.endsOn),
      isVoid: row.isVoid === 1,
      recordedByActionId: WorkforceIdValue.restoreOpaque(
        "personnel_action",
        row.recordedByActionId,
      ),
      recordedAt: row.recordedAt instanceof Date ? row.recordedAt.getTime() : row.recordedAt,
    }
  }
}
