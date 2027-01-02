import { requireExtensionAccess } from "@/api/http/require-extension-access"
import { flushArchive } from "@/api/http/app/flush-archive"
import { requestChannel } from "@/lib/request-channel"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { HTTPException } from "hono/http-exception"
import { AuthorizeCollectionAccess } from "@open-base/core/collection/collection/interface/queries/authorize-collection-access"

export function collectionAuthorization(
  c: Context<HonoEnv>,
  props: Readonly<{
    permission: string
    target: { action: string; appId?: string; collectionId?: string; recordId?: string }
  }>,
) {
  c.header("Cache-Control", "no-store")
  const authentication = c.var.bearerReadAuthentication
  if (!authentication) {
    throw new HTTPException(401)
  }
  const archived = c.env.APP_AUDIT_ARCHIVE !== undefined || c.env.APP_AUDIT_PUBLIC_KEY !== undefined
  if (archived && (!c.env.APP_AUDIT_ARCHIVE || !c.env.APP_AUDIT_PUBLIC_KEY)) {
    throw new HTTPException(503)
  }

  const businessDate = c.var.companyBusinessDate.resolve({
    now: c.var.now().toISOString(),
    timeZone: c.env.COMPANY_TIME_ZONE,
  })

  const authorization = new AuthorizeCollectionAccess(c)
  return authorization.execute({
    permission: props.permission,
    target: props.target,
    authentication,
    archived,
    channel: requestChannel.getStore() ?? "api",
    requestId: c.var.auditContext.requestId,
    businessDate: businessDate instanceof Error ? null : businessDate,
    flushArchive: () => flushArchive(c.env),
    extensionAccess: (keys, machine, permission, target) =>
      requireExtensionAccess(c.env, keys, machine, permission, target),
  })
}
