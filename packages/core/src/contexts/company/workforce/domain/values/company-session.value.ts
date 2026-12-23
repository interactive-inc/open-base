import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { EmploymentStatus } from "@open-base/core/company/employment/domain/values/employment-status.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

type Props = Readonly<{
  accountId: AccountIdValue["value"]
  employeeId: EmployeeId
  employmentStatus: EmploymentStatus
  permissions: ReadonlySet<string>
  roleKeys: ReadonlyArray<string>
}>

/** 認証済みSystem AccountとCompany上の在籍・権限を結び付けた実行主体。 */
export class CompanySessionValue {
  readonly accountId
  readonly employeeId
  readonly employmentStatus
  readonly permissions
  readonly roleKeys
  constructor(props: Props) {
    this.accountId = props.accountId
    this.employeeId = props.employeeId
    this.employmentStatus = props.employmentStatus
    this.permissions = props.permissions
    this.roleKeys = props.roleKeys
    Object.freeze(this)
  }

  hasPermission(permission: string): boolean {
    return permission.length > 0 && this.permissions.has(permission)
  }
}
