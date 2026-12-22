import { createContext } from "@open-base/core/lib/database/create-context"
import type { SystemSignedInSession } from "@open-base/core/system/identity/interface/request-environment/system-signed-in-session-channel"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import {
  ResolveBearerAccountAdapter,
  type VerifiedExternalAccessTokenAccount,
} from "@open-base/core/system/identity/infrastructure/adapters/auth/resolve-bearer-account.adapter"
import { SystemD1AuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-authorization.adapter"

type SystemBearerPrincipalResolution =
  | Readonly<{
      kind: "authorized"
      accountId: AccountId
      tokenVersion: number
      readAuthentication: SystemReadAuthentication
      permissionKeys: ReadonlySet<string>
      scopedPermissionKeys: ReadonlyMap<string, ReadonlySet<string>>
      roleKeys: ReadonlyArray<string>
    }>
  | Readonly<{ kind: "rejected" }>
  | Readonly<{ kind: "unavailable"; stage: "authentication" | "authorization" }>

/**
 * Bearerを外部access tokenまたはSystem sessionとして検証し、主体と現在のglobal権限を返す。
 * Service Binding RPCが検証済みの主体を渡したときは、tokenを読まずに同じ照合だけを通す。
 * 拒否理由は返さず、Account状態の推測を防ぐ。HTTP middlewareへの注入は呼び出し側が行う。
 */
export async function resolveSystemBearerPrincipal(
  context: Parameters<ResolveBearerAccountAdapter["forIdentity"]>[0],
  input:
    | Readonly<{ signedInSession: SystemSignedInSession; now: Date }>
    | Readonly<{ token: string; now: Date }>
    | Readonly<{ serviceBindingAccount: VerifiedExternalAccessTokenAccount; now: Date }>,
): Promise<SystemBearerPrincipalResolution> {
  if (!Number.isSafeInteger(input.now.getTime())) {
    return { kind: "unavailable", stage: "authorization" }
  }
  const adapter = new ResolveBearerAccountAdapter(createContext(context)).forIdentity(context)
  const account =
    "token" in input
      ? await adapter.resolve({ token: input.token, now: input.now })
      : "signedInSession" in input
        ? await adapter.resolveSignedIn({ session: input.signedInSession, now: input.now })
        : await adapter.resolveVerifiedExternal({
            external: input.serviceBindingAccount,
            now: input.now,
          })
  if (account.kind === "unavailable") {
    return { kind: "unavailable", stage: "authentication" }
  }
  if (account.kind === "rejected") {
    return { kind: "rejected" }
  }
  const authorization = await new SystemD1AuthorizationAdapter(
    createContext(context),
  ).resolveForAccount({ accountId: account.accountId, resource: null, at: input.now })
  if (authorization instanceof Error) {
    return { kind: "unavailable", stage: "authorization" }
  }
  if (authorization === null) {
    return { kind: "rejected" }
  }
  return {
    kind: "authorized",
    accountId: account.accountId,
    tokenVersion: account.tokenVersion,
    readAuthentication: account.readAuthentication,
    permissionKeys: authorization.permissionKeys,
    scopedPermissionKeys: authorization.scopedPermissionKeys,
    roleKeys: authorization.roleKeys,
  }
}
