import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/domain/values/account-id.value"
import { z } from "zod"

const zAccountId = z.uuid().lowercase().brand<"AccountId">()

export async function resolveSystemAccountIdsForEmployees(
  c: Context,
  employeeIds: ReadonlyArray<EmployeeId>,
): Promise<ReadonlyArray<AccountId> | Error> {
  if (employeeIds.length === 0) {
    return []
  }
  try {
    const accountLinks = new ReadCompanyAccountEmployeeLinks(c)
    const links = await accountLinks.findMany({ employeeIds })
    if (links instanceof Error) {
      return links
    }
    const accountIds: AccountId[] = []
    for (const row of links) {
      const accountId = zAccountId.safeParse(row.accountId)
      if (!accountId.success) {
        return new Error("Company link contains an invalid Account ID")
      }
      accountIds.push(accountId.data)
    }
    return accountIds
  } catch (cause) {
    return cause instanceof Error
      ? cause
      : new Error("failed to resolve Employee Account IDs", { cause })
  }
}
