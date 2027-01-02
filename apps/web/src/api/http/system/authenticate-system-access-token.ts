import type { SystemHonoEnv } from "@/api/http/system/system-hono-env"
import { ResolveBearerPrincipal } from "@open-base/core/access/authorization/interface/queries/resolve-bearer-principal"
import { SystemSignedInSessionChannel } from "@/api/http/auth/system-signed-in-session-channel"
import { SystemInvalidSessionError, SystemSessionUnavailableError } from "@/api/http/system/errors"
import { systemFactory } from "@/api/http/system/system-factory"
import { BearerAuthorizationService } from "@open-base/core/access/authorization/domain/services/bearer-authorization.service"
import { SystemServiceBindingAccountChannel } from "@/api/http/system/system-service-binding-account-channel"
import type { Context } from "hono"

const bearer = new BearerAuthorizationService()

/**
 * Service Binding RPCが検証済みの主体を渡したときは、Authorization headerを読まずにそれを使う。
 * それ以外はAuthorization headerのBearerだけを読む。
 */
async function authenticate(
  c: Context<SystemHonoEnv>,
  now: Date,
): ReturnType<ResolveBearerPrincipal["execute"]> {
  const principals = new ResolveBearerPrincipal(c)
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
    throw new SystemInvalidSessionError()
  }
  return await principals.execute({ env: c.env, credential: { token: authorization.token }, now })
}

/** access tokenと現在のAccount / IAM状態を検証してSystem主体だけを注入する。 */
export const authenticateSystemAccessToken = systemFactory.createMiddleware(
  async (context, next) => {
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemSessionUnavailableError()
    }

    const principal = await authenticate(context, now)
    if (principal.kind === "unavailable") {
      throw new SystemSessionUnavailableError()
    }
    if (principal.kind === "rejected") {
      throw new SystemInvalidSessionError()
    }

    context.set("userId", principal.accountId)
    context.set("systemAccessToken", principal.systemAccessToken)
    context.set("bearerReadAuthentication", principal.readAuthentication)
    context.set("accountTokenVersion", principal.tokenVersion)
    context.set("accountSessionFamilyId", principal.readAuthentication.sessionFamilyId)
    context.set("permissions", principal.permissionKeys)
    context.set("scopedPermissions", principal.scopedPermissionKeys)
    context.set("role", principal.roleKeys[0] ?? "authenticated")
    context.set("roleKeys", principal.roleKeys)
    await next()
  },
)
