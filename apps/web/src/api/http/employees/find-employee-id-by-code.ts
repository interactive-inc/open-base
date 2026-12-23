import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { Context } from "@open-base/core/lib/database/execution-context"

/** 委任先のCompany Employee IDを、会社営業日の従業員名簿のcodeから解決する。 */
export async function findEmployeeIdByCode(
  context: Context,
  employeeCode: string,
): Promise<EmployeeId | null> {
  const employee = await new CompanyEmployeeDirectory(context).findByCode(employeeCode)
  if (employee instanceof Error) {
    throw employee
  }
  return employee?.id ?? null
}
