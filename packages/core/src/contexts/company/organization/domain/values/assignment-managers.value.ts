import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { ManagementGraphValue } from "@open-base/core/company/organization/domain/values/management-graph.value"
import { WorkforceInvariantViolationValue } from "@open-base/core/company/organization/domain/values/workforce-invariant-violation.value"
import type { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

type Props = Readonly<{ schedules: ReadonlyArray<WorkforceScheduleValue> }>

/** 所属に記録した上長。上長の在籍と循環は、ほかの従業員の履歴と突き合わせないと分からない。 */
export class AssignmentManagersValue {
  private readonly schedules: ReadonlyArray<WorkforceScheduleValue>

  constructor(props: Props) {
    this.schedules = props.schedules
    Object.freeze(this)
  }

  /** 全ての日を調べる代わりに、期間の始まりと終わりの日だけを古い順に調べる。 */
  get violation(): WorkforceInvariantViolationValue | null {
    const dates = [...new Set(this.schedules.flatMap((schedule) => schedule.boundaryDates))].sort()

    for (const date of dates) {
      const relations = this.relationsOn(date)

      for (const relation of relations) {
        const manager = this.schedules.find(
          (schedule) => schedule.employeeId === relation.managerEmployeeId,
        )

        if (manager === undefined || !manager.isActiveAt(date)) {
          return new WorkforceInvariantViolationValue({
            code: "manager_not_active",
            message: "manager is not active on assignment date",
          })
        }
      }

      if (new ManagementGraphValue({ relations }).hasCycle) {
        return new WorkforceInvariantViolationValue({
          code: "manager_cycle",
          message: "management chain contains a cycle",
        })
      }
    }

    return null
  }

  private relationsOn(date: CalendarDate) {
    return this.schedules.flatMap((schedule) =>
      schedule.assignments.flatMap((assignment) =>
        !assignment.isVoid &&
        assignment.managerEmployeeId !== null &&
        new HalfOpenPeriod(assignment).containsDate(date)
          ? [{ employeeId: assignment.employeeId, managerEmployeeId: assignment.managerEmployeeId }]
          : [],
      ),
    )
  }
}
