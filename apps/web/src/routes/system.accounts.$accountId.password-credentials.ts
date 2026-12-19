/** /system/accounts/:accountId/password-credentials */
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import {
  SystemForbiddenError,
  SystemInvalidSessionError,
  SystemPasswordCredentialNotFoundError,
  SystemPasswordInvalidError,
  SystemPasswordUnavailableError,
} from "@/lib/system/errors"
import { zAccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/auth/system-password.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { hashPassword } from "@open-base/core/system/identity/lib/auth/hash-password"
import { SystemPasswordResetAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-password-reset.adapter"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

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
    const repository = new SystemPasswordResetAdapter({
      env: { DB: context.env.DB },
    })
    const identityIds = await repository.findIdentityIds(targetAccountId.data)
    if (identityIds instanceof Error) {
      throw new SystemPasswordUnavailableError()
    }
    if (identityIds.length === 0) {
      throw new SystemPasswordCredentialNotFoundError()
    }
    const passwordHash = await hashPassword(body.password, pepper).catch((caught: unknown) =>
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
    const auditEvent = createAuditEvent({
      actorAccountId: actorAccountId.data,
      action: SYSTEM_AUDIT_ACTIONS.systemPasswordCredentialReset,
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
    const auditStatements = new SystemAuditEventRepository({
      env: { DB: context.env.DB },
    }).prepareAppend(auditEvent)
    const reset = await repository.reset({
      actorAccountId: actorAccountId.data,
      targetAccountId: targetAccountId.data,
      passwordHash,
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
