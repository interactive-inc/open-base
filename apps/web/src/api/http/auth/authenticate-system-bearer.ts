import type { HonoEnv } from "@/bindings"
import { UnauthorizedError } from "@/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ResolveBearerPrincipal } from "@open-base/core/system/authorization/interface/queries/resolve-bearer-principal"
import { BearerAuthorizationService } from "@open-base/core/system/authorization/domain/services/bearer-authorization.service"
import { SystemServiceBindingAccountChannel } from "@/api/http/system/system-service-binding-account-channel"
import { SystemSignedInSessionChannel } from "@/api/http/auth/system-signed-in-session-channel"
import type { Context } from "hono"

const bearer = new BearerAuthorizationService()

const INVALID_TOKEN_MESSAGE = "invalid token"

/**
 * Service Binding RPCが検証済みの主体を渡したときは、Authorization headerを読まずにそれを使う。
 * 次にBetter Authのサインイン済みセッションを使い、無ければAuthorization headerのBearerを読む。
 */
async function resolvePrincipal(
  c: Context<HonoEnv>,
  now: Date,
  beforeAuthorization: (accountId: string) => Promise<void>,
): ReturnType<ResolveBearerPrincipal["execute"]> {
  const principals = new ResolveBearerPrincipal(createContext({ env: c.env }), beforeAuthorization)
  const serviceBindingAccount = new SystemServiceBindingAccountChannel({ env: c.env }).read()
  if (serviceBindingAccount !== null) {
    return await principals.execute({ env: c.env, credential: { serviceBindingAccount }, now })
  }
  const signedInSession = new SystemSignedInSessionChannel({ env: c.env }).read()
  if (signedInSession !== null) {
    return await principals.execute({ env: c.env, credential: { signedInSession }, now })
  }

  const authorization = bearer.read(c.req.header("authorization"))
  if (authorization.kind !== "token") {
    throw new UnauthorizedError(INVALID_TOKEN_MESSAGE)
  }
  return await principals.execute({
    env: c.env,
    credential: { token: authorization.token },
    now,
  })
}

/**
 * サインイン済みセッション、外部access token、機械credentialのaccess tokenを検証し、System主体を注入する。
 * Service Binding RPCが検証済みの主体を渡したときは、Authorization headerを読まずにそれを使う。
 */
export async function authenticateSystemBearer<T = void>(
  c: Context<HonoEnv>,
  beforeAuthorization?: (accountId: string) => Promise<T>,
): Promise<T | undefined> {
  const now = new Date(c.env.NOW ?? Date.now())
  if (!Number.isSafeInteger(now.getTime())) {
    throw new UnauthorizedError("account authorization is unavailable")
  }

  let membership: T | undefined
  const principal = await resolvePrincipal(c, now, async (accountId) => {
    membership = await beforeAuthorization?.(accountId)
  })
  if (principal.kind === "unavailable") {
    throw new UnauthorizedError(
      principal.stage === "authentication"
        ? "account authentication is unavailable"
        : "account authorization is unavailable",
    )
  }
  // System operationの拒否理由（Account不在、非active、失効）は応答へ出さず、Account状態の推測を防ぐ。
  if (principal.kind === "rejected") {
    throw new UnauthorizedError(INVALID_TOKEN_MESSAGE)
  }

  c.set("userId", principal.accountId)
  c.set("accountTokenVersion", principal.tokenVersion)
  c.set("bearerReadAuthentication", principal.readAuthentication)
  c.set("permissions", principal.permissionKeys)
  c.set("scopedPermissions", principal.scopedPermissionKeys)
  c.set("role", principal.roleKeys[0] ?? "authenticated")
  c.set("roleKeys", principal.roleKeys)
  return membership
}
