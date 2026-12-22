/** /system/accounts/:accountId/role-bindings/:bindingId */
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import {
  SystemForbiddenError,
  SystemIAMUnavailableError,
  SystemInvalidSessionError,
  SystemLastRootBindingError,
  SystemRoleBindingNotFoundError,
} from "@/lib/system/errors"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { roleBindingIdSchema } from "@open-base/core/system/authorization/lib/access/role-binding"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/iam/system-role-catalog.repository"
import { SystemRoleBindingRepository } from "@open-base/core/system/authorization/infrastructure/repositories/iam/system-role-binding.repository"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"

// @authorization permission iam:write - live権限・token失効・last-rootを同じ更新境界で検査する
export const DELETE = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new SystemForbiddenError()
    }
    const actorAccountId = zAccountId.safeParse(context.var.userId)
    const targetAccountId = zAccountId.safeParse(context.req.param("accountId"))
    const bindingId = roleBindingIdSchema.safeParse(context.req.param("bindingId"))
    if (!actorAccountId.success) {
      throw new SystemInvalidSessionError()
    }
    if (!targetAccountId.success || !bindingId.success) {
      throw new SystemRoleBindingNotFoundError()
    }
    const repository = new SystemRoleBindingRepository(context)
    const binding = await repository.find(bindingId.data)
    if (binding instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    if (
      binding === null ||
      binding.accountId !== targetAccountId.data ||
      binding.revokedAt !== null
    ) {
      throw new SystemRoleBindingNotFoundError()
    }
    const systemRoleCatalogRepository = new SystemRoleCatalogRepository(context)
    const role = await systemRoleCatalogRepository.find(binding.roleId)
    if (role instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    if (role === null) {
      throw new SystemRoleBindingNotFoundError()
    }
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemIAMUnavailableError()
    }
    const beforeJson = StableSystemAuditJsonValue.create({
      account_id: binding.accountId,
      resource:
        binding.resource === null ? null : { id: binding.resource.id, type: binding.resource.type },
      role_id: binding.roleId,
    })
    if (beforeJson instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const auditEvent = createAuditEvent(context.var.uuid(), {
      actorAccountId: actorAccountId.data,
      action: SYSTEM_AUDIT_ACTIONS.systemIamRoleBindingRevoked,
      targetType: "system:role-binding",
      targetId: binding.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: beforeJson?.toString() ?? null,
      afterJson: null,
      metadataJson: null,
      occurredAt: now,
    })
    if (auditEvent instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(auditEvent)
    const revocation = await repository.revoke(
      actorAccountId.data,
      role,
      binding,
      now,
      auditStatements,
    )
    if (revocation instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    if (revocation === "forbidden") {
      throw new SystemForbiddenError()
    }
    if (revocation === "not_found") {
      throw new SystemRoleBindingNotFoundError()
    }
    if (revocation === "last_root") {
      throw new SystemLastRootBindingError()
    }

    return context.body(null, 204)
  },
)
