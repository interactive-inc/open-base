import { createContext } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { RoleBindingResource } from "@open-base/core/system/authorization/lib/access/role-binding"
import { SystemD1AuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-authorization.adapter"

/** Accountの指定時点・資源に対する権限を解決する。 */
export function resolveSystemAuthorization(
  database: D1Database,
  command: Readonly<{
    accountId: AccountId
    resource: RoleBindingResource | null
    at: Date
  }>,
) {
  return new SystemD1AuthorizationAdapter(createContext(database)).resolveForAccount(command)
}

export type ResolvedSystemAuthorization = NonNullable<
  Exclude<Awaited<ReturnType<typeof resolveSystemAuthorization>>, Error>
>
