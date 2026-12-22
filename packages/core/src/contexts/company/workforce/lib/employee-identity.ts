import { isCanonicalEmployeeText } from "@open-base/core/company/kernel/lib/employee-text"
import { type Employee } from "@open-base/core/company/workforce/lib/workforce-schedule"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

/** Company Employee profileが保存方式によらない共通制約を満たすかを返す。 */
function isCanonicalEmployeeIdentity(employee: Employee): boolean {
  return (
    isCanonicalEmployeeText(employee.officialName, 200) &&
    isCanonicalEmployeeText(employee.employeeCode, 64) &&
    isCanonicalEmployeeText(employee.email, 320) &&
    isCanonicalEmployeeText(employee.phone, 64)
  )
}

function toEmployeeId(value: number | string): EmployeeId {
  return restoreOpaqueWorkforceId("employee", String(value))
}

export const employeeIdentity = Object.freeze({ isCanonicalEmployeeIdentity, toEmployeeId })
