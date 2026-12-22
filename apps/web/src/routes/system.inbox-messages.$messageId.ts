import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemInboxRepository } from "@open-base/core/system/delivery/infrastructure/repositories/events/system-inbox.repository"
import { authorizeSystemOperation } from "@/lib/system/authorization/authorize-system-operation"
import {
  SystemDeliveryConflictError,
  SystemDeliveryNotFoundError,
  SystemDeliveryUnavailableError,
  SystemForbiddenError,
} from "@/lib/system/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission integration:write - inboxを処理済みまたは拒否へ一度だけ確定する
export const PATCH = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ messageId: z.string().regex(/^\S{1,255}$/) }).strict()),
  zValidator(
    "json",
    z.discriminatedUnion("outcome", [
      z.object({ outcome: z.literal("processed") }).strict(),
      z
        .object({
          outcome: z.literal("rejected"),
          reason_code: z.string().regex(/^[a-z][a-z0-9_.:-]{0,199}$/),
        })
        .strict(),
    ]),
  ),
  async (context) => {
    const now = context.var.now()
    if (!authorizeSystemOperation(context.var.permissions, "integration:write", now)) {
      throw new SystemForbiddenError()
    }
    const accountId = zAccountId.safeParse(context.var.userId)
    if (!accountId.success) {
      throw new SystemDeliveryUnavailableError(accountId.error)
    }
    const input = context.req.valid("json")
    const messageId = context.req.valid("param").messageId
    const after = StableSystemAuditJsonValue.create({
      outcome: input.outcome,
      reason_code: input.outcome === "rejected" ? input.reason_code : null,
    })
    if (after === null || after instanceof Error) {
      throw new SystemDeliveryUnavailableError(after)
    }
    const event = createAuditEvent(context.var.uuid(), {
      actorAccountId: accountId.data,
      action:
        input.outcome === "processed"
          ? SYSTEM_AUDIT_ACTIONS.systemInboxProcessed
          : SYSTEM_AUDIT_ACTIONS.systemInboxRejected,
      targetType: "system:inbox_message",
      targetId: messageId,
      outcome: "succeeded",
      reasonCode: input.outcome === "rejected" ? input.reason_code : null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: after.toString(),
      metadataJson: null,
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemDeliveryUnavailableError(event)
    }
    const inboxRepository = new SystemInboxRepository(context)
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const result = await inboxRepository.completeInbox(
      messageId,
      input.outcome,
      input.outcome === "rejected" ? input.reason_code : null,
      now,
      auditStatements,
    )
    if (result instanceof Error) {
      throw new SystemDeliveryUnavailableError(result)
    }
    if (result === "not_found") {
      throw new SystemDeliveryNotFoundError()
    }
    if (result === "conflict") {
      throw new SystemDeliveryConflictError()
    }
    return context.body(null, 204)
  },
)
