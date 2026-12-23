import { WorkforceInvariantViolationValue } from "@open-base/core/company/organization/domain/values/workforce-invariant-violation.value"
import type { AccountEmployeeLink } from "@open-base/core/company/workforce/domain/values/account-employee-link.value"
import type { EmployeeSnapshotValue } from "@open-base/core/company/workforce/domain/values/employee-snapshot.value"
import type { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"

type Props = Readonly<{
  employee: EmployeeSnapshotValue
  schedule: WorkforceScheduleValue
  accountLink: AccountEmployeeLink | null
}>

/** 組織の検証に使う一人の従業員。氏名と連絡先、履歴、対応するSystem Accountを一緒に扱う。 */
export class WorkforceMemberValue {
  readonly employee: EmployeeSnapshotValue
  readonly schedule: WorkforceScheduleValue
  readonly accountLink: AccountEmployeeLink | null

  constructor(props: Props) {
    this.employee = props.employee
    this.schedule = props.schedule
    this.accountLink = props.accountLink
    Object.freeze(this)
  }

  /** 履歴に依らない食い違い。氏名と連絡先の形、別人のアカウントの対応を確かめる。 */
  get profileViolation(): WorkforceInvariantViolationValue | null {
    if (!this.employee.isCanonical) {
      return new WorkforceInvariantViolationValue({
        code: "invalid_employee",
        message: "employee profile is not canonical",
      })
    }

    if (this.accountLink !== null && this.accountLink.employeeId !== this.employee.id) {
      return new WorkforceInvariantViolationValue({
        code: "account_link_mismatch",
        message: "account link belongs to another employee",
      })
    }

    return null
  }

  withSchedule(schedule: WorkforceScheduleValue): WorkforceMemberValue {
    return new WorkforceMemberValue({
      employee: this.employee,
      schedule,
      accountLink: this.accountLink,
    })
  }
}
