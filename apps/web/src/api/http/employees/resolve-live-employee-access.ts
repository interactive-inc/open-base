import { resolveCompanyLiveEmployeeAccess } from "@/lib/company/operations/resolve-company-live-employee-access"
import type { CompanyContext } from "@open-base/core/company/workforce/configuration/company-context"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

export function resolveLiveEmployeeAccess(c: CompanyContext, employeeId: EmployeeId) {
  return resolveCompanyLiveEmployeeAccess(c, employeeId)
}
