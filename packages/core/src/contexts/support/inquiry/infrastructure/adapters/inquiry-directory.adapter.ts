import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { OpenPrincipalDirectory } from "@open-base/core/system/identity/interface/operations/open-principal-directory"
import { OpenAccountDirectory } from "@open-base/core/system/identity/interface/operations/open-account-directory"
import { RequireActivePrincipal } from "@open-base/core/system/identity/interface/queries/require-active-principal"
import { OpenRoleDirectory } from "@open-base/core/system/authorization/interface/operations/open-role-directory"
import type { Context } from "@open-base/core/lib/database/execution-context"

export class InquiryDirectoryAdapter {
  constructor(private readonly c: Context) {}

  async findPrincipal(
    principalId: string,
  ): Promise<{ kind: string; accountId: AccountId } | null | Error> {
    const principals = new OpenPrincipalDirectory(this.c)
    const principal = await principals.find({ principalId })

    if (principal === null || principal instanceof Error) {
      return principal
    }

    return { kind: principal.kind, accountId: principal.accountId }
  }

  async accountStatus(accountId: AccountId): Promise<string | null | Error> {
    const accounts = new OpenAccountDirectory(this.c)
    const account = await accounts.find(accountId)

    return account instanceof Error ? account : (account?.status ?? null)
  }

  activePrincipalGuard(principalId: string, kinds: ("human" | "agent")[]) {
    const guard = new RequireActivePrincipal(this.c)

    return guard.prepare(principalId, kinds)
  }

  async rolePermissions(roleKey: string): Promise<readonly string[] | Error> {
    const roles = new OpenRoleDirectory(this.c)
    const entries = await roles.findMany()

    if (entries instanceof Error) {
      return entries
    }

    return entries.find((role) => role.key === roleKey)?.permissionKeys ?? []
  }
}
