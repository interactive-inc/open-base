import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemSignedInSessionChannel } from "@open-base/core/system/identity/interface/request-environment/system-signed-in-session-channel"
import { ResolveBearerAccountAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/resolve-bearer-account.adapter"
import { SystemInvalidSessionError, SystemSessionUnavailableError } from "@/lib/system/errors"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { SystemD1AuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-authorization.adapter"
import { readBearerAuthorization } from "@/lib/system/operations/bearer-authorization"
import { SystemServiceBindingAccountChannel } from "@/lib/system/request-environment/system-service-binding-account-channel"

/**
 * Service Binding RPCが検証済みの主体を渡したときは、Authorization headerを読まずにそれを使う。
 * それ以外はAuthorization headerのBearerだけを読む。
 */
async function authenticate(
  c: Context & Parameters<ResolveBearerAccountAdapter["forIdentity"]>[0],
  header: string | undefined,
  now: Date,
): Promise<Awaited<ReturnType<ReturnType<ResolveBearerAccountAdapter["forIdentity"]>["resolve"]>>> {
  const env = c.env
  const adapter = new ResolveBearerAccountAdapter(c).forIdentity({ env })
  const serviceBindingAccount = new SystemServiceBindingAccountChannel({ env }).read()
  if (serviceBindingAccount !== null) {
    return await adapter.resolveVerifiedExternal({ external: serviceBindingAccount, now })
  }

  const signedIn = new SystemSignedInSessionChannel({ env }).read()
  if (signedIn !== null) {
    return await adapter.resolveSignedIn({ session: signedIn, now })
  }

  const authorization = readBearerAuthorization(header)
  if (authorization.kind !== "token") {
    throw new SystemInvalidSessionError()
  }
  return await adapter.resolve({ token: authorization.token, now })
}

/** access tokenと現在のAccount / IAM状態を検証してSystem主体だけを注入する。 */
export const authenticateSystemAccessToken = systemFactory.createMiddleware(
  async (context, next) => {
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemSessionUnavailableError()
    }

    const authentication = await authenticate(context, context.req.header("authorization"), now)
    if (authentication.kind === "unavailable") {
      throw new SystemSessionUnavailableError()
    }
    if (authentication.kind === "rejected") {
      throw new SystemInvalidSessionError()
    }

    const accountAuthorization = await new SystemD1AuthorizationAdapter(context).resolveForAccount({
      accountId: authentication.accountId,
      resource: null,
      at: now,
    })
    if (accountAuthorization instanceof Error) {
      throw new SystemSessionUnavailableError()
    }
    if (accountAuthorization === null) {
      throw new SystemInvalidSessionError()
    }

    context.set("userId", authentication.accountId)
    context.set("systemAccessToken", authentication.systemAccessToken)
    context.set("bearerReadAuthentication", authentication.readAuthentication)
    context.set("accountTokenVersion", authentication.tokenVersion)
    context.set("accountSessionFamilyId", authentication.readAuthentication.sessionFamilyId)
    context.set("permissions", accountAuthorization.permissionKeys)
    context.set("scopedPermissions", accountAuthorization.scopedPermissionKeys)
    context.set("role", accountAuthorization.roleKeys[0] ?? "authenticated")
    context.set("roleKeys", accountAuthorization.roleKeys)
    await next()
  },
)
