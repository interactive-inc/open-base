/** /system/integration-exchanges */
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { CreateIntegrationExchange } from "@open-base/core/system/integration/application/integration/create-integration-exchange"
import { IntegrationExchangeEntity } from "@open-base/core/system/integration/domain/entities/integration-exchange.entity"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemIntegrationExchangeRepository } from "@open-base/core/system/integration/infrastructure/repositories/integration/system-integration-exchange.repository"
import { authorizeSystemOperation } from "@/lib/system/authorization/authorize-system-operation"
import {
  SystemForbiddenError,
  SystemIntegrationConflictError,
  SystemIntegrationInvalidError,
  SystemIntegrationUnavailableError,
} from "@/lib/system/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { systemIntegrationExchangeResponse } from "@/lib/system/responses/system-integration-exchange-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission integration:read - Connector単位の外部交換履歴を読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("query", z.object({ connector_id: z.uuid().lowercase() })),
  async (context) => {
    const connectorId = context.req.valid("query").connector_id
    if (
      !authorizeSystemOperation(context.var.permissions, "integration:read", context.var.now(), {
        scopedPermissionKeys: context.var.scopedPermissions,
        resource: { type: "system:connector", id: connectorId },
      })
    ) {
      throw new SystemForbiddenError()
    }
    const systemIntegrationExchangeRepository = new SystemIntegrationExchangeRepository(context)
    const exchanges = await systemIntegrationExchangeRepository.findMany(connectorId)
    if (exchanges instanceof Error) {
      throw new SystemIntegrationUnavailableError(exchanges)
    }
    return context.json({ exchanges: exchanges.map(systemIntegrationExchangeResponse) }, 200)
  },
)

// @authorization permission integration:write - digestとidempotency keyで交換を開始する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "json",
    z.object({
      id: z.uuid().lowercase(),
      connector_id: z.uuid().lowercase(),
      direction: z.enum(["inbound", "outbound"]),
      operation_key: z.string().regex(/^[a-z][a-z0-9_.:-]{0,199}$/),
      idempotency_key: z.string().regex(/^\S{1,255}$/),
      payload_digest: z.string().regex(/^[0-9a-f]{64}$/),
    }),
  ),
  async (context) => {
    const now = context.var.now()
    const body = context.req.valid("json")
    if (
      !authorizeSystemOperation(context.var.permissions, "integration:write", now, {
        scopedPermissionKeys: context.var.scopedPermissions,
        resource: { type: "system:connector", id: body.connector_id },
      })
    ) {
      throw new SystemForbiddenError()
    }
    const input = {
      id: body.id,
      connectorId: body.connector_id,
      direction: body.direction,
      operationKey: body.operation_key,
      idempotencyKey: body.idempotency_key,
      payloadDigest: body.payload_digest,
      status: "pending",
      attempt: 1,
      externalReference: null,
      lastErrorCode: null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    } as const
    const exchange = IntegrationExchangeEntity.create(input)
    if (exchange instanceof Error) {
      throw new SystemIntegrationInvalidError(exchange)
    }
    const after = StableSystemAuditJsonValue.create(systemIntegrationExchangeResponse(exchange))
    if (after === null || after instanceof Error) {
      throw new SystemIntegrationUnavailableError(after)
    }
    const event = createAuditEvent(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: SYSTEM_AUDIT_ACTIONS.systemIntegrationExchangeCreated,
      targetType: "system:integration_exchange",
      targetId: exchange.id,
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
    const repository = new SystemIntegrationExchangeRepository(context)
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const createIntegrationExchange = new CreateIntegrationExchange(context, {
      write: (value, expectedExchange) =>
        repository.write(value, expectedExchange, auditStatements),
    })
    const result = await createIntegrationExchange.execute(input)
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
      { exchange: systemIntegrationExchangeResponse(result.exchange), replayed: result.replayed },
      result.replayed ? 200 : 201,
    )
  },
)
