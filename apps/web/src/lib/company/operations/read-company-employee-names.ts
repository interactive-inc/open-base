import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { CompanyEmployeeDirectoryReadAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/employee-directory-read.adapter"

/** 業務contextへ、会社営業日時点の公開Person氏名だけを返すCompany境界。 */
export function readCompanyEmployeeNames(
  c: Context,
  employeeIds: ReadonlyArray<EmployeeId>,
): Promise<ReadonlyMap<EmployeeId, string> | Error> {
  return CompanyEmployeeDirectoryReadAdapter.findNames({
    database: c.var.database,
    now: c.var.now().toISOString(),
    timeZone: c.env.COMPANY_TIME_ZONE,
    employeeIds,
  })
}
