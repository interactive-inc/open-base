import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ReadSystemPrincipal } from "@open-base/core/system/identity/interface/queries/read-system-principal"
import { SystemAccountDirectory } from "@open-base/core/system/identity/interface/queries/system-account-directory"
import { ReadSystemRoles } from "@open-base/core/system/authorization/interface/queries/read-system-roles"
import type { Context } from "@open-base/core/lib/database/execution-context"

export class InquiryDirectoryAdapter {
  constructor(private readonly c: Context) {}

  async findPrincipal(
    principalId: string,
  ): Promise<{ kind: string; accountId: AccountIdValue["value"] } | null | Error> {
    const principal = await new ReadSystemPrincipal(this.c).execute({ principalId })

    if (principal === null || principal instanceof Error) {
      return principal
    }

    return { kind: principal.kind, accountId: principal.accountId }
  }

  async accountStatus(accountId: AccountIdValue["value"]): Promise<string | null | Error> {
    const accounts = new SystemAccountDirectory(this.c)
    const account = await accounts.find(accountId)

    return account instanceof Error ? account : (account?.status ?? null)
  }

  async rolePermissions(roleKey: string): Promise<readonly string[] | Error> {
    const entries = await new ReadSystemRoles(this.c).execute()

    if (entries instanceof Error) {
      return entries
    }

    return entries.find((role) => role.key === roleKey)?.permissionKeys ?? []
  }
}
