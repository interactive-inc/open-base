import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import type { WorkforcePeriod } from "@open-base/core/company/workforce/domain/values/workforce-period.value"
import { WorkforceResponsibilityTypeValue } from "@open-base/core/company/workforce/domain/values/workforce-responsibility-type.value"
import { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"

type Props = Readonly<{
  employments: LifecycleSchedule["employments"]
  statuses: LifecycleSchedule["statuses"]
  assignments: LifecycleSchedule["assignments"]
  responsibilities: LifecycleSchedule["responsibilities"]
}>

type Period = LifecycleSchedule[keyof LifecycleSchedule][number]

/**
 * 追記した版の履歴から、期間ごとに最新の版だけを残した履歴。最新の版が取消の期間は含めず、開始日と期間の識別子の順に
 * 並べる。
 */
export class LatestLifecycleScheduleValue {
  readonly employments
  readonly statuses
  readonly assignments
  readonly responsibilities

  constructor(props: Props) {
    this.employments = LatestLifecycleScheduleValue.latestOf(props.employments)
    this.statuses = LatestLifecycleScheduleValue.latestOf(props.statuses)
    this.assignments = LatestLifecycleScheduleValue.latestOf(props.assignments)
    this.responsibilities = LatestLifecycleScheduleValue.latestOf(props.responsibilities)
    Object.freeze(this)
  }

  /** 組織の整合を検査する形に、従業員ごとに分ける。 */
  toWorkforceSchedules(): ReadonlyArray<WorkforceScheduleValue> {
    const employeeIds = new Set(
      [...this.employments, ...this.statuses, ...this.assignments, ...this.responsibilities].map(
        (period) => period.employeeId,
      ),
    )

    return [...employeeIds]
      .sort((left, right) => left.localeCompare(right))
      .map(
        (employeeId) =>
          new WorkforceScheduleValue({
            employeeId,
            employments: this.employments
              .filter((period) => period.employeeId === employeeId)
              .map((period) => ({
                ...LatestLifecycleScheduleValue.versionOf(period),
                employmentId: period.employmentId,
                employeeId,
              })),
            statuses: this.statuses
              .filter((period) => period.employeeId === employeeId)
              .map((period) => ({
                ...LatestLifecycleScheduleValue.versionOf(period),
                employmentId: period.employmentPeriodId,
                employeeId,
                status: period.status === "active" ? "ACTIVE" : "ON_LEAVE",
              })),
            assignments: this.assignments
              .filter((period) => period.employeeId === employeeId)
              .map((period) => ({
                ...LatestLifecycleScheduleValue.versionOf(period),
                employmentId: period.employmentPeriodId,
                employeeId,
                organizationUnitId: period.organizationUnitId,
                assignmentType: period.assignmentType === "primary" ? "PRIMARY" : "CONCURRENT",
                positionTitle: period.positionTitle,
                managerEmployeeId: period.managerEmployeeId,
              })),
            responsibilities: this.responsibilities
              .filter((period) => period.employeeId === employeeId)
              .map((period) => ({
                ...LatestLifecycleScheduleValue.versionOf(period),
                employmentId: period.employmentId,
                employeeId,
                organizationUnitId: period.organizationUnitId,
                responsibilityType: WorkforceResponsibilityTypeValue.fromPersonnelAction(
                  period.responsibilityType,
                ).type,
              })),
          }),
      )
  }

  private static latestOf<TPeriod extends Period>(
    periods: ReadonlyArray<TPeriod>,
  ): ReadonlyArray<TPeriod> {
    const latest = new Map<string, TPeriod>()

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
          left.startsOn.localeCompare(right.startsOn) ||
          left.periodId.localeCompare(right.periodId),
      )
  }

  private static versionOf(period: Period): WorkforcePeriod {
    return {
      periodId: WorkforceIdValue.restoreOpaque("period", period.periodId),
      revision: period.revision,
      startsOn: CalendarDateValue.restore(period.startsOn),
      endsOn: period.endsOn === null ? null : CalendarDateValue.restore(period.endsOn),
      isVoid: period.isVoid,
      recordedByActionId: WorkforceIdValue.restoreOpaque(
        "personnel_action",
        period.recordedByActionId,
      ),
      recordedAt: period.recordedAt,
    }
  }
}
