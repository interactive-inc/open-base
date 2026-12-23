import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentStatus } from "@open-base/core/company/employment/domain/values/employment-status.value"

/** Accountに対応する会社上の主体。申請の画面と一覧が氏名と在籍の状態を出すために使う。 */
export type CompanyAccountParticipant = Readonly<{
  accountId: AccountIdValue["value"]
  employeeId: EmployeeId
  employeeCode: string | null
  employeeName: string
  departmentName: string | null
  status: EmploymentStatus | null
}>
