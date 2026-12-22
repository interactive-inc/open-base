/** /system/integration-exchanges/:exchangeId */
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { UpdateIntegrationExchange } from "@open-base/core/system/integration/application/integration/update-integration-exchange"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemIntegrationExchangeRepository } from "@open-base/core/system/integration/infrastructure/repositories/integration/system-integration-exchange.repository"
import { authorizeSystemOperation } from "@/lib/system/authorization/authorize-system-operation"
import {
  SystemForbiddenError,
  SystemIntegrationConflictError,
  SystemIntegrationInvalidError,
  SystemIntegrationNotFoundError,
  SystemIntegrationUnavailableError,
} from "@/lib/system/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { systemIntegrationExchangeResponse } from "@/lib/system/responses/system-integration-exchange-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const systemIntegrationExchangeAuditActions = Object.freeze({
  pending: SYSTEM_AUDIT_ACTIONS.systemIntegrationExchangePending,
  succeeded: SYSTEM_AUDIT_ACTIONS.systemIntegrationExchangeSucceeded,
  failed: SYSTEM_AUDIT_ACTIONS.systemIntegrationExchangeFailed,
  cancelled: SYSTEM_AUDIT_ACTIONS.systemIntegrationExchangeCancelled,
})

// @authorization permission integration:read - 一つの外部交換を読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ exchangeId: z.uuid().lowercase() })),
  async (context) => {
    const systemIntegrationExchangeRepository = new SystemIntegrationExchangeRepository(context)
    const exchange = await systemIntegrationExchangeRepository.find(
      context.req.valid("param").exchangeId,
    )
    if (exchange instanceof Error) {
      throw new SystemIntegrationUnavailableError(exchange)
    }
    if (exchange === null) {
      throw new SystemIntegrationNotFoundError()
    }
    if (
      !authorizeSystemOperation(context.var.permissions, "integration:read", context.var.now(), {
        scopedPermissionKeys: context.var.scopedPermissions,
        resource: { type: "system:connector", id: exchange.connectorId },
      })
    ) {
      throw new SystemForbiddenError()
    }
    return context.json({ exchange: systemIntegrationExchangeResponse(exchange) }, 200)
  },
)

// @authorization permission integration:write - 交換を成功・失敗・取消・retryへ進める
export const PATCH = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ exchangeId: z.uuid().lowercase() })),
  zValidator(
    "json",
    z.object({
      status: z.enum(["pending", "succeeded", "failed", "cancelled"]),
      external_reference: z.string().trim().min(1).max(512).nullable().default(null),
      error_code: z
        .string()
        .regex(/^[a-z][a-z0-9_.:-]{0,199}$/)
        .nullable()
        .default(null),
    }),
  ),
  async (context) => {
    const now = context.var.now()
    const body = context.req.valid("json")
    const repository = new SystemIntegrationExchangeRepository(context)
    const exchangeId = context.req.valid("param").exchangeId
    const current = await repository.find(exchangeId)
    if (current instanceof Error) {
      throw new SystemIntegrationUnavailableError(current)
    }
    if (current === null) {
      throw new SystemIntegrationNotFoundError()
    }
    if (
      !authorizeSystemOperation(context.var.permissions, "integration:write", now, {
        scopedPermissionKeys: context.var.scopedPermissions,
        resource: { type: "system:connector", id: current.connectorId },
      })
    ) {
      throw new SystemForbiddenError()
    }
    const updated = current.transition(body.status, now, {
      externalReference: body.external_reference,
      errorCode: body.error_code,
    })
    if (updated instanceof Error) {
      throw new SystemIntegrationInvalidError(updated)
    }
    const before = StableSystemAuditJsonValue.create(systemIntegrationExchangeResponse(current))
    const after = StableSystemAuditJsonValue.create(systemIntegrationExchangeResponse(updated))
    if (before === null || after === null || before instanceof Error || after instanceof Error) {
      throw new SystemIntegrationUnavailableError(
        before === null || before instanceof Error ? before : after,
      )
    }
    const event = createAuditEvent(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: systemIntegrationExchangeAuditActions[body.status],
      targetType: "system:integration_exchange",
      targetId: current.id,
      outcome: "succeeded",
      reasonCode: body.error_code,
      authorizationJson: null,
      beforeJson: before.toString(),
      afterJson: after.toString(),
      metadataJson: null,
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemIntegrationUnavailableError(event)
    }
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const updateIntegrationExchange = new UpdateIntegrationExchange(context, {
      find: () => Promise.resolve(current),
      write: (value, expectedExchange) =>
        repository.write(value, expectedExchange, auditStatements),
    })
    const result = await updateIntegrationExchange.execute({
      id: exchangeId,
      status: body.status,
      at: now,
      externalReference: body.external_reference,
      errorCode: body.error_code,
    })
    if (result === null) {
      throw new SystemIntegrationNotFoundError()
    }
    if (result instanceof Error) {
      throw new SystemIntegrationInvalidError(result)
    }
    if (result.kind === "conflict") {
      throw new SystemIntegrationConflictError()
    }
    if (result.kind === "unavailable") {
      throw new SystemIntegrationUnavailableError(result.cause)
    }
    return context.json({ exchange: systemIntegrationExchangeResponse(result.exchange) }, 200)
  },
)
