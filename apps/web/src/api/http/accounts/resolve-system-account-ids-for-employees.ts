import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"

export async function resolveSystemAccountIdsForEmployees(
  c: Context,
  employeeIds: ReadonlyArray<EmployeeId>,
): Promise<ReadonlyArray<AccountIdValue["value"]> | Error> {
  if (employeeIds.length === 0) {
    return []
  }
  try {
    const accountLinks = new ReadCompanyAccountEmployeeLinks(c)
    const links = await accountLinks.findMany({ employeeIds })
    if (links instanceof Error) {
      return links
    }
    return links.map((link) => new AccountIdValue({ value: link.accountId }).value)
  } catch (cause) {
    return cause instanceof Error
      ? cause
      : new Error("failed to resolve Employee Account IDs", { cause })
  }
}
