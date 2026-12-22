import { resolveCompanyLiveEmployeeAccess } from "@/lib/company/operations/resolve-company-live-employee-access"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export function resolveLiveEmployeeAccess(c: Context, employeeId: EmployeeId) {
  return resolveCompanyLiveEmployeeAccess(c, employeeId)
}
