import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { HTTPException } from "hono/http-exception"
import { prepareSystemReadAuthorization } from "@open-base/core/system/authorization/interface/operations/prepare-system-read-authorization"
import { prepareSystemAuditEventAppend } from "@open-base/core/system/audit/interface/operations/prepare-system-audit-event-append"

export async function prepareRoutineAccess(c: Context<HonoEnv>, permission: string) {
  c.header("Cache-Control", "no-store")
  const authentication = c.var.bearerReadAuthentication
  if (!authentication) throw new HTTPException(401)
  const machine = authentication.machineCredentialId !== null
  if (permission === "routine:manage" && machine) throw new HTTPException(403)
  const database = c.env.DB
  const now = c.var.now()
  const proof = await prepareSystemReadAuthorization({ database, authentication, at: now })
  if (proof instanceof Error) throw new HTTPException(503)
  if (!proof?.permissionKeys.has(permission)) throw new HTTPException(403)
  const guards = proof.assertions(now)
  if (guards instanceof Error) throw new HTTPException(403)
  return {
    database,
    now,
    accountId: authentication.accountId,
    machine,
    guards,
    audit(
      targetType: string,
      targetId: string,
      revision: number,
      action = "work_execution.recorded",
      details: Readonly<Record<string, unknown>> = {},
    ) {
      const event = createAuditEvent({
        actorAccountId: authentication.accountId,
        action,
        targetType,
        targetId,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: JSON.stringify({ permission }),
        beforeJson: null,
        afterJson: null,
        metadataJson: JSON.stringify({
          ...details,
          revision,
          request_id: c.var.auditContext.requestId,
        }),
        occurredAt: now,
      })
      if (event instanceof Error) throw new HTTPException(503)
      return prepareSystemAuditEventAppend({ database, event })
    },
  }
}
