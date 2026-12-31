import { SystemOperationGuard } from "@/api/http/system/system-operation-guard"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemMachineCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/system-machine-credential.repository"
import { authorizeSystemOperation } from "@/api/http/system/authorize-system-operation"
import {
  SystemForbiddenError,
  SystemPrincipalNotFoundError,
  SystemPrincipalUnavailableError,
} from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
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
    const identifiers = context.req.valid("param")
    const metadata = StableSystemAuditJsonValue.create({ status: "revoked" })
    if (metadata === null || metadata instanceof Error) {
      throw new SystemPrincipalUnavailableError(metadata)
    }
    const event = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "authMachineCredentialRevoked" }).value,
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
    const auditRepository = new SystemAuditWriter(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const result = await systemMachineCredentialRepository.revoke(
      context.var.userId,
      identifiers.principalId,
      identifiers.credentialId,
      now,
      auditStatements,
      await new SystemOperationGuard(context).prepare("iam:write"),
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

    if (result === "unchanged") {
      await new SystemOperationGuard(context).check("iam:write")
    }
    return context.body(null, 204)
  },
)
