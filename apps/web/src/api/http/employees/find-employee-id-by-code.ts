import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { Context } from "@open-base/core/lib/database/execution-context"

/** 委任先のCompany Employee IDを、会社営業日の従業員名簿のcodeから解決する。 */
export async function findEmployeeIdByCode(
  context: Context,
  employeeCode: string,
): Promise<EmployeeId | null> {
  const employee = await new OpenCompanyEmployeeDirectory(context).findByCode(employeeCode)
  if (employee instanceof Error) {
    throw employee
  }
  return employee?.id ?? null
}
