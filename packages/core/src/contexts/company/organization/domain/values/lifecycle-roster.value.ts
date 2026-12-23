import { AssignmentManagersValue } from "@open-base/core/company/organization/domain/values/assignment-managers.value"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { WorkforceInvariantViolationValue } from "@open-base/core/company/organization/domain/values/workforce-invariant-violation.value"
import { WorkforceScheduleConsistencyValue } from "@open-base/core/company/organization/domain/values/workforce-schedule-consistency.value"
import type { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"

type Props = Readonly<{
  schedules: ReadonlyArray<WorkforceScheduleValue>
  organizationUnitPeriods: ReadonlyArray<OrganizationUnitPeriodValue>
}>

/** 会社の全従業員の履歴。上長の在籍と循環は全員が揃わないと確かめられない。 */
export class LifecycleRosterValue {
  private readonly schedules: ReadonlyArray<WorkforceScheduleValue>
  private readonly organizationUnitPeriods: ReadonlyArray<OrganizationUnitPeriodValue>

  constructor(props: Props) {
    this.schedules = props.schedules
    this.organizationUnitPeriods = props.organizationUnitPeriods
    Object.freeze(this)
  }

  /** 一人ずつの食い違いを先に、従業員どうしの関係を後に確かめる。 */
  get violation(): WorkforceInvariantViolationValue | null {
    const employeeIds = new Set<string>()

    for (const schedule of this.schedules) {
      if (employeeIds.has(schedule.employeeId)) {
        return new WorkforceInvariantViolationValue({
          code: "invalid_employee",
          message: "employee appears more than once",
        })
      }

      employeeIds.add(schedule.employeeId)

      const violation = new WorkforceScheduleConsistencyValue({
        schedule,
        organizationUnitPeriods: this.organizationUnitPeriods,
      }).violation

      if (violation !== null) {
        return violation
      }
    }

    return new AssignmentManagersValue({ schedules: this.schedules }).violation
  }
}
