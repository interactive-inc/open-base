import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemMachineCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/iam/system-machine-credential.repository"
import { authorizeSystemOperation } from "@/lib/system/authorization/authorize-system-operation"
import {
  SystemForbiddenError,
  SystemInvalidSessionError,
  SystemPrincipalNotFoundError,
  SystemPrincipalUnavailableError,
} from "@/lib/system/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const params = z
  .object({
    principalId: z.string().regex(/^\S{1,255}$/),
    credentialId: z.string().regex(/^\S{1,255}$/),
  })
  .strict()

// @authorization permission iam:write - step-up後、対象Accountの全permissionを持つactorだけがcredentialを失効し履歴を保持する
export const DELETE = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator("param", params),
  zValidator("json", z.object({ reason: z.string().trim().min(1).max(200) }).strict()),
  async (context) => {
    const now = context.var.now()
    if (!authorizeSystemOperation(context.var.permissions, "iam:write", now)) {
      throw new SystemForbiddenError()
    }
    const actorAccountId = zAccountId.safeParse(context.var.userId)
    if (!actorAccountId.success) {
      throw new SystemInvalidSessionError()
    }
    const identifiers = context.req.valid("param")
    const metadata = StableSystemAuditJsonValue.create({ status: "revoked" })
    if (metadata === null || metadata instanceof Error) {
      throw new SystemPrincipalUnavailableError(metadata)
    }
    const event = createAuditEvent(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: SYSTEM_AUDIT_ACTIONS.authMachineCredentialRevoked,
      targetType: "system:machine_credential",
      targetId: identifiers.credentialId,
      outcome: "succeeded",
      reasonCode: context.req.valid("json").reason,
      authorizationJson: null,
      beforeJson: null,
      afterJson: metadata.toString(),
      metadataJson: null,
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemPrincipalUnavailableError(event)
    }
    const systemMachineCredentialRepository = new SystemMachineCredentialRepository(context)
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const result = await systemMachineCredentialRepository.revoke(
      actorAccountId.data,
      identifiers.principalId,
      identifiers.credentialId,
      now,
      auditStatements,
    )
    if (result instanceof Error) {
      throw new SystemPrincipalUnavailableError(result)
    }
    if (result === "not_found") {
      throw new SystemPrincipalNotFoundError()
    }
    if (result === "forbidden") {
      throw new SystemForbiddenError()
    }

    return context.body(null, 204)
  },
)
