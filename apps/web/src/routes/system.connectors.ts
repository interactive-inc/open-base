/** /system/connectors */
import { OpenAuditedConnectors } from "@open-base/core/system/integration/interface/operations/open-audited-connectors"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { CreateSystemConnector } from "@open-base/core/system/integration/application/integration/create-system-connector"
import { SystemConnectorEntity } from "@open-base/core/system/integration/domain/entities/system-connector.entity"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemConnectorRepository } from "@open-base/core/system/integration/infrastructure/repositories/integration/system-connector.repository"
import { authorizeSystemOperation } from "@/lib/system/authorization/authorize-system-operation"
import {
  SystemForbiddenError,
  SystemIntegrationConflictError,
  SystemIntegrationInvalidError,
  SystemIntegrationUnavailableError,
} from "@/lib/system/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { systemConnectorResponse } from "@/lib/system/responses/system-connector-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission integration:read - Connector定義だけを読む
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  if (!authorizeSystemOperation(context.var.permissions, "integration:read", context.var.now())) {
    throw new SystemForbiddenError()
  }
  const systemConnectorRepository = new SystemConnectorRepository(context)
  const connectors = await systemConnectorRepository.findMany()
  if (connectors instanceof Error) {
    throw new SystemIntegrationUnavailableError(connectors)
  }
  return context.json({ connectors: connectors.map(systemConnectorResponse) }, 200)
})

// @authorization permission integration:write - secretを含まないConnector定義を作成する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator(
    "json",
    z
      .object({
        id: z.uuid().lowercase(),
        key: z.string().regex(/^[a-z][a-z0-9_-]{0,62}$/),
        name: z.string().trim().min(1).max(200),
        direction: z.enum(["inbound", "outbound", "bidirectional"]),
        transport: z.enum(["api", "file", "webhook"]),
      })
      .strict(),
  ),
  async (context) => {
    const now = context.var.now()
    if (!authorizeSystemOperation(context.var.permissions, "integration:write", now)) {
      throw new SystemForbiddenError()
    }
    const body = context.req.valid("json")
    const input = {
      id: body.id,
      key: body.key,
      name: body.name,
      direction: body.direction,
      transport: body.transport,
      status: "active",
      revision: 1,
      createdAt: now,
      updatedAt: now,
    } as const
    const connector = SystemConnectorEntity.create(input)
    if (connector instanceof Error) {
      throw new SystemIntegrationInvalidError(connector)
    }
    const after = StableSystemAuditJsonValue.create(systemConnectorResponse(connector))
    if (after === null || after instanceof Error) {
      throw new SystemIntegrationUnavailableError(after)
    }
    const event = createAuditEvent(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: SYSTEM_AUDIT_ACTIONS.systemConnectorCreated,
      targetType: "system:connector",
      targetId: body.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: after.toString(),
      metadataJson: null,
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemIntegrationUnavailableError(event)
    }
    const auditRepository = new SystemAuditEventRepository(context)
    const createSystemConnector = new CreateSystemConnector(context, {
      connectors: new OpenAuditedConnectors(context, auditRepository.prepareAppend(event)),
    })
    const result = await createSystemConnector.execute(input)
    if (result instanceof Error) {
      throw new SystemIntegrationInvalidError(result)
    }
    if (result.kind === "conflict") {
      throw new SystemIntegrationConflictError()
    }
    if (result.kind === "unavailable") {
      throw new SystemIntegrationUnavailableError(result.cause)
    }
    return context.json(
      {
        connector: systemConnectorResponse(result.connector),
        replayed: result.kind === "replayed",
      },
      result.kind === "replayed" ? 200 : 201,
    )
  },
)
