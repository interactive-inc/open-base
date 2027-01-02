import { factory } from "@/api/http/factory"
import { requestChannel } from "@/lib/request-channel"
import { SystemAuditEventValue } from "@open-base/core/audit/audit/domain/values/system-audit-event.value"
import { AuditArchiveAdapter } from "@open-base/core/collection/collection/infrastructure/adapters/audit-archive.adapter"
import { appKeySchema } from "@/api/http/app/app-key.schema"
import { applicationIdSchema } from "@/api/http/app/application-id.schema"
import { z } from "zod"

const target = z.object({
  appId: applicationIdSchema,
  exceptionId: z.uuid().lowercase().optional(),
  grantId: z.uuid().lowercase().optional(),
  action: appKeySchema.optional(),
  view: appKeySchema.optional(),
})
/** 業務バッチの失敗や認可拒否を、取り消された更新と別に記録する。 */
export const auditAppFailure = factory.createMiddleware(async (c, next) => {
  await next()
  if (c.res.status < 400) {
    return
  }
  const auth = c.var.bearerReadAuthentication
  if (!auth) {
    return
  }
  const parsed = target.safeParse(await c.req.json().catch(() => null))
  const failure = c.error?.message ?? ""
  if (/system_read_authorization_changed|app_grant_changed/.test(failure)) {
    c.res = c.json({ error: "forbidden" }, 403)
  } else if (/app_snapshot_changed|extension_target_unavailable/.test(failure)) {
    c.res = c.json({ error: "conflict" }, 409)
  } else if (failure.includes("app_archive_delayed")) {
    c.res = c.json({ error: "unavailable" }, 503)
  }
  const status = c.res.status
  const event = SystemAuditEventValue.create(c.var.uuid(), {
    actorAccountId: auth.accountId,
    action: "apps.request",
    targetType: "app",
    targetId: parsed.success ? parsed.data.appId : null,
    outcome: status === 401 || status === 403 ? "denied" : "failed",
    reasonCode: "http_" + status,
    authorizationJson: JSON.stringify({
      credentialId: auth.machineCredentialId,
      channel: requestChannel.getStore() ?? "api",
    }),
    beforeJson: null,
    afterJson: null,
    metadataJson: JSON.stringify({
      request_id: c.var.auditContext.requestId,
      path: c.req.routePath,
      operation: parsed.data?.action ?? parsed.data?.view,
      exceptionId: parsed.data?.exceptionId,
      grantId: parsed.data?.grantId,
    }),
    occurredAt: c.var.now(),
  })
  if (event instanceof Error) {
    console.error(
      JSON.stringify({
        event: "app_audit_unavailable",
        requestId: c.var.auditContext.requestId,
        cause: "invalid_event",
      }),
    )
    c.res = c.json({ error: "unavailable" }, 503)
    return
  }
  const database = c.env.DB
  try {
    await database.batch([...new AuditArchiveAdapter(c).prepare(event)])
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "app_audit_unavailable",
        requestId: c.var.auditContext.requestId,
        cause: error instanceof Error ? error.name : "storage_error",
      }),
    )
    c.res = c.json({ error: "unavailable" }, 503)
    return
  }
})
