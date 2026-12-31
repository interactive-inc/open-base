import { SystemOperationGuard } from "@/api/http/system/system-operation-guard"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemConnectorRepository } from "@open-base/core/system/integration/infrastructure/repositories/system-connector.repository"
import { authorizeSystemOperation } from "@/api/http/system/authorize-system-operation"
import {
  SystemForbiddenError,
  SystemIntegrationConflictError,
  SystemIntegrationInvalidError,
  SystemIntegrationNotFoundError,
  SystemIntegrationUnavailableError,
} from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { systemConnectorResponse } from "@/api/http/system/system-connector-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission integration:write - step-upとexpected revisionでConnectorを停止・再開する
export const PATCH = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator("param", z.object({ connectorId: z.uuid().lowercase() }).strict()),
  zValidator(
    "json",
    z
      .object({
        name: z.string().trim().min(1).max(200),
        status: z.enum(["active", "disabled"]),
        expected_revision: z.number().int().min(1),
        reason: z.string().trim().min(1).max(200),
      })
      .strict(),
  ),
  async (context) => {
    const now = context.var.now()
    const connectorId = context.req.valid("param").connectorId
    if (
      !authorizeSystemOperation(context.var.permissions, "integration:write", now, {
        scopedPermissionKeys: context.var.scopedPermissions,
        resource: { type: "system:connector", id: connectorId },
      })
    ) {
      throw new SystemForbiddenError()
    }
    const repository = new SystemConnectorRepository(context)
    const current = await repository.find(connectorId)
    if (current instanceof Error) {
      throw new SystemIntegrationUnavailableError(current)
    }
    if (current === null) {
      throw new SystemIntegrationNotFoundError()
    }
    const body = context.req.valid("json")
    if (current.revision !== body.expected_revision) {
      throw new SystemIntegrationConflictError()
    }
    const changed = current.revise({ name: body.name, status: body.status, at: now })
    if (changed instanceof Error) {
      throw new SystemIntegrationInvalidError(changed)
    }
    const before = StableSystemAuditJsonValue.create(systemConnectorResponse(current))
    const after = StableSystemAuditJsonValue.create(systemConnectorResponse(changed))
    if (before === null || after === null || before instanceof Error || after instanceof Error) {
      throw new SystemIntegrationUnavailableError(
        before === null || before instanceof Error ? before : after,
      )
    }
    const event = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemConnectorUpdated" }).value,
      targetType: "system:connector",
      targetId: current.id,
      outcome: "succeeded",
      reasonCode: body.reason,
      authorizationJson: null,
      beforeJson: before.toString(),
      afterJson: after.toString(),
      metadataJson: null,
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemIntegrationUnavailableError(event)
    }
    const auditRepository = new SystemAuditWriter(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const update = await repository.update(
      changed,
      body.expected_revision,
      auditStatements,
      await new SystemOperationGuard(context).prepare("integration:write", { connectorId }),
    )
    if (update instanceof Error) {
      throw new SystemIntegrationUnavailableError(update)
    }
    if (update === "not_found") {
      throw new SystemIntegrationNotFoundError()
    }
    if (update === "forbidden") {
      throw new SystemForbiddenError()
    }
    if (update === "conflict") {
      throw new SystemIntegrationConflictError()
    }
    return context.json({ connector: systemConnectorResponse(changed) }, 200)
  },
)
