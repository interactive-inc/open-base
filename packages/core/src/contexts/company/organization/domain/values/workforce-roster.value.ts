import { LifecycleRosterValue } from "@open-base/core/company/organization/domain/values/lifecycle-roster.value"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { WorkforceInvariantViolationValue } from "@open-base/core/company/organization/domain/values/workforce-invariant-violation.value"
import type { WorkforceMemberValue } from "@open-base/core/company/organization/domain/values/workforce-member.value"
import { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"

type Props = Readonly<{
  members: ReadonlyArray<WorkforceMemberValue>
  organizationUnitPeriods: ReadonlyArray<OrganizationUnitPeriodValue>
}>

/** 会社の全従業員。一つのSystem Accountは一人の従業員にだけ対応する。 */
export class WorkforceRosterValue {
  private readonly members: ReadonlyArray<WorkforceMemberValue>
  private readonly organizationUnitPeriods: ReadonlyArray<OrganizationUnitPeriodValue>

  constructor(props: Props) {
    this.members = props.members
    this.organizationUnitPeriods = props.organizationUnitPeriods
    Object.freeze(this)
  }

  /** アカウントの対応と氏名を先に、履歴と組織の整合を後に確かめる。 */
  get violation(): WorkforceInvariantViolationValue | null {
    const accountIds = new Set<string>()

    for (const member of this.members) {
      if (member.accountLink !== null) {
        if (accountIds.has(member.accountLink.accountId)) {
          return new WorkforceInvariantViolationValue({
            code: "duplicate_account_link",
            message: "system account is linked more than once",
          })
        }

        accountIds.add(member.accountLink.accountId)
      }

      if (member.profileViolation !== null) {
        return member.profileViolation
      }
    }

    return new LifecycleRosterValue({
      // 初期状態は組織の整合に関わらないので渡さない。
      schedules: this.members.map(
        (member) =>
          new WorkforceScheduleValue({
            employeeId: member.employee.id,
            employments: member.schedule.employments,
            statuses: member.schedule.statuses,
            assignments: member.schedule.assignments,
            responsibilities: member.schedule.responsibilities,
          }),
      ),
      organizationUnitPeriods: this.organizationUnitPeriods,
    }).violation
  }
}
