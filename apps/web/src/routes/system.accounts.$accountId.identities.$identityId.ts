/** /system/accounts/:accountId/identities/:identityId */
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import {
  SystemForbiddenError,
  SystemIdentityNotFoundError,
  SystemIdentityUnavailableError,
  SystemInvalidSessionError,
  SystemLastActiveIdentityError,
  SystemLastRootIdentityError,
} from "@/lib/system/errors"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { zIdentityId } from "@open-base/core/system/identity/lib/authentication/identity-id"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemIdentityCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/identity/system-identity-catalog.repository"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"

// @authorization permission iam:read - 一つのIdentity bindingと公開profileだけを読む
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:read")) {
    throw new SystemForbiddenError()
  }
  const accountId = zAccountId.safeParse(context.req.param("accountId"))
  const identityId = zIdentityId.safeParse(context.req.param("identityId"))
  if (!accountId.success || !identityId.success) {
    throw new SystemIdentityNotFoundError()
  }
  const systemIdentityCatalogRepository = new SystemIdentityCatalogRepository(context)
  const identity = await systemIdentityCatalogRepository.find(identityId.data)
  if (identity instanceof Error) {
    throw new SystemIdentityUnavailableError()
  }
  if (identity === null || identity.binding.accountId !== accountId.data) {
    throw new SystemIdentityNotFoundError()
  }

  return context.json(
    {
      id: identity.binding.id,
      account_id: identity.binding.accountId,
      provider: identity.binding.provider,
      subject: identity.binding.subject,
      state: identity.binding.state,
      email: identity.email,
      email_verified: identity.isEmailVerified,
      last_used_at: identity.lastUsedAt?.toISOString() ?? null,
      created_at: identity.binding.createdAt.toISOString(),
      activated_at: identity.binding.activatedAt?.toISOString() ?? null,
      revoked_at: identity.binding.revokedAt?.toISOString() ?? null,
    },
    200,
  )
})

// @authorization permission iam:write - last active Identityとlast-rootを原子的に保護する
export const DELETE = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new SystemForbiddenError()
    }
    const actorAccountId = zAccountId.safeParse(context.var.userId)
    const targetAccountId = zAccountId.safeParse(context.req.param("accountId"))
    const identityId = zIdentityId.safeParse(context.req.param("identityId"))
    if (!actorAccountId.success) {
      throw new SystemInvalidSessionError()
    }
    if (!targetAccountId.success || !identityId.success) {
      throw new SystemIdentityNotFoundError()
    }
    const repository = new SystemIdentityCatalogRepository(context)
    const identity = await repository.find(identityId.data)
    if (identity instanceof Error) {
      throw new SystemIdentityUnavailableError()
    }
    if (
      identity === null ||
      identity.binding.accountId !== targetAccountId.data ||
      identity.binding.state !== "active"
    ) {
      throw new SystemIdentityNotFoundError()
    }
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemIdentityUnavailableError()
    }
    const beforeJson = StableSystemAuditJsonValue.create({
      account_id: identity.binding.accountId,
      email: identity.email,
      email_verified: identity.isEmailVerified,
      provider: identity.binding.provider,
      subject: identity.binding.subject,
    })
    if (beforeJson instanceof Error) {
      throw new SystemIdentityUnavailableError()
    }
    const auditEvent = createAuditEvent(context.var.uuid(), {
      actorAccountId: actorAccountId.data,
      action: SYSTEM_AUDIT_ACTIONS.systemIdentityRevoked,
      targetType: "system:identity",
      targetId: identity.binding.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: beforeJson?.toString() ?? null,
      afterJson: null,
      metadataJson: null,
      occurredAt: now,
    })
    if (auditEvent instanceof Error) {
      throw new SystemIdentityUnavailableError()
    }
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(auditEvent)
    const revocation = await repository.revoke({
      actorAccountId: actorAccountId.data,
      identity,
      now,
      auditStatements,
    })
    if (revocation instanceof Error) {
      throw new SystemIdentityUnavailableError()
    }
    if (revocation === "forbidden") {
      throw new SystemForbiddenError()
    }
    if (revocation === "not_found") {
      throw new SystemIdentityNotFoundError()
    }
    if (revocation === "last_active_identity") {
      throw new SystemLastActiveIdentityError()
    }
    if (revocation === "last_root") {
      throw new SystemLastRootIdentityError()
    }

    return context.body(null, 204)
  },
)
