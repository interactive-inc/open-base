/** /system/accounts/:accountId/password-credentials */
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import {
  SystemForbiddenError,
  SystemInvalidSessionError,
  SystemPasswordCredentialNotFoundError,
  SystemPasswordInvalidError,
  SystemPasswordUnavailableError,
} from "@/api/http/system/errors"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/system-password.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { PasswordHashValue } from "@open-base/core/system/identity/domain/values/password-hash.value"
import { SystemPasswordResetAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-password-reset.adapter"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const zAccountId = z.uuid().lowercase().brand<"AccountId">()

// @authorization permission iam:write - credential変更・token失効・監査を同じtransactionで確定する
export const PATCH = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator("json", z.object({ password: z.string().min(12).max(200) }).strict()),
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new SystemForbiddenError()
    }
    const actorAccountId = zAccountId.safeParse(context.var.userId)
    const targetAccountId = zAccountId.safeParse(context.req.param("accountId"))
    if (!actorAccountId.success) {
      throw new SystemInvalidSessionError()
    }
    if (!targetAccountId.success) {
      throw new SystemPasswordCredentialNotFoundError()
    }
    const body = context.req.valid("json")
    if (!(SystemPasswordValue.create(body.password) instanceof SystemPasswordValue)) {
      throw new SystemPasswordInvalidError()
    }
    const pepper = context.env.PEPPER_SECRET
    if (pepper === undefined || pepper.length === 0) {
      throw new SystemPasswordUnavailableError()
    }
    const repository = new SystemPasswordResetAdapter(context)
    const identityIds = await repository.findIdentityIds(targetAccountId.data)
    if (identityIds instanceof Error) {
      throw new SystemPasswordUnavailableError()
    }
    if (identityIds.length === 0) {
      throw new SystemPasswordCredentialNotFoundError()
    }
    const passwordHash = await PasswordHashValue.derive(body.password, pepper).catch(
      (caught: unknown) =>
        caught instanceof Error ? caught : new Error("failed to hash System password"),
    )
    if (passwordHash instanceof Error) {
      console.error(
        JSON.stringify({ event: "system_password_reset_hash_failed", error: passwordHash.name }),
      )
      throw new SystemPasswordUnavailableError()
    }
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemPasswordUnavailableError()
    }
    const afterJson = StableSystemAuditJsonValue.create({ changed_at: now.toISOString() })
    if (afterJson instanceof Error) {
      throw new SystemPasswordUnavailableError()
    }
    const auditEvent = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: actorAccountId.data,
      action: new SystemAuditActionValue({ name: "systemPasswordCredentialReset" }).value,
      targetType: "system:account",
      targetId: targetAccountId.data,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: afterJson?.toString() ?? null,
      metadataJson: null,
      occurredAt: now,
    })
    if (auditEvent instanceof Error) {
      throw new SystemPasswordUnavailableError()
    }
    const auditRepository = new SystemAuditWriter(context)
    const auditStatements = auditRepository.prepareAppend(auditEvent)
    const reset = await repository.reset({
      actorAccountId: actorAccountId.data,
      targetAccountId: targetAccountId.data,
      passwordHash: passwordHash.value,
      now,
      auditStatements,
      additionalStatements:
        context.var.preparePasswordCredentialReset?.(targetAccountId.data) ?? [],
    })
    if (reset instanceof Error) {
      throw new SystemPasswordUnavailableError()
    }
    if (reset === "forbidden") {
      throw new SystemForbiddenError()
    }
    if (reset === "not_found") {
      throw new SystemPasswordCredentialNotFoundError()
    }

    return context.body(null, 204)
  },
)
