/** /system/integration-exchanges/:exchangeId/reconciliations */
import { OpenAuditedReconciliations } from "@open-base/core/system/integration/interface/operations/open-audited-reconciliations"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { ReconcileIntegrationExchange } from "@open-base/core/system/integration/application/integration/reconcile-integration-exchange"
import { ReconciliationRunEntity } from "@open-base/core/system/integration/domain/entities/reconciliation-run.entity"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemIntegrationExchangeRepository } from "@open-base/core/system/integration/infrastructure/repositories/integration/system-integration-exchange.repository"
import { SystemReconciliationRepository } from "@open-base/core/system/integration/infrastructure/repositories/integration/system-reconciliation.repository"
import { authorizeSystemOperation } from "@/lib/system/authorization/authorize-system-operation"
import {
  SystemForbiddenError,
  SystemIntegrationConflictError,
  SystemIntegrationInvalidError,
  SystemIntegrationUnavailableError,
} from "@/lib/system/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { systemReconciliationRunResponse } from "@/lib/system/responses/system-reconciliation-run-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const exchangeParam = z.object({ exchangeId: z.uuid().lowercase() })

// @authorization permission integration:read - 外部交換の照合履歴を読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", exchangeParam),
  async (context) => {
    const exchangeId = context.req.valid("param").exchangeId
    const systemIntegrationExchangeRepository = new SystemIntegrationExchangeRepository(context)
    const exchange = await systemIntegrationExchangeRepository.find(exchangeId)
    if (exchange instanceof Error) {
      throw new SystemIntegrationUnavailableError(exchange)
    }
    if (
      exchange === null ||
      !authorizeSystemOperation(context.var.permissions, "integration:read", context.var.now(), {
        scopedPermissionKeys: context.var.scopedPermissions,
        resource: { type: "system:connector", id: exchange.connectorId },
      })
    ) {
      throw new SystemForbiddenError()
    }
    const systemReconciliationRepository = new SystemReconciliationRepository(context)
    const runs = await systemReconciliationRepository.findMany(exchangeId)
    if (runs instanceof Error) {
      throw new SystemIntegrationUnavailableError(runs)
    }
    return context.json(
      {
        reconciliations: runs.map((run) => ({
          ...run,
          created_at: new Date(run.created_at).toISOString(),
        })),
      },
      200,
    )
  },
)

// @authorization permission integration:write - immutable assertionとsemantic item差分を記録する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", exchangeParam),
  zValidator(
    "json",
    z.object({
      id: z.uuid().lowercase(),
      connector_id: z.uuid().lowercase(),
      assertion: z.object({
        id: z.uuid().lowercase(),
        external_key: z.string().trim().min(1).max(512),
        external_version: z.string().trim().min(1).max(255),
        payload_digest: z.string().regex(/^[0-9a-f]{64}$/),
        observed_at: z.string().datetime(),
      }),
      local_version: z.string().trim().min(1).max(255),
      items: z
        .array(
          z.object({
            key: z.string().trim().min(1).max(512),
            local_digest: z
              .string()
              .regex(/^[0-9a-f]{64}$/)
              .nullable(),
            external_digest: z
              .string()
              .regex(/^[0-9a-f]{64}$/)
              .nullable(),
          }),
        )
        .min(1)
        .max(10_000),
    }),
  ),
  async (context) => {
    const now = context.var.now()
    const body = context.req.valid("json")
    const exchangeId = context.req.valid("param").exchangeId
    const systemIntegrationExchangeRepository = new SystemIntegrationExchangeRepository(context)
    const exchange = await systemIntegrationExchangeRepository.find(exchangeId)
    if (exchange instanceof Error) {
      throw new SystemIntegrationUnavailableError(exchange)
    }
    if (
      exchange === null ||
      exchange.connectorId !== body.connector_id ||
      !authorizeSystemOperation(context.var.permissions, "integration:write", now, {
        scopedPermissionKeys: context.var.scopedPermissions,
        resource: { type: "system:connector", id: exchange.connectorId },
      })
    ) {
      throw new SystemForbiddenError()
    }
    const assertionInput = {
      id: body.assertion.id,
      connectorId: body.connector_id,
      exchangeId,
      externalKey: body.assertion.external_key,
      externalVersion: body.assertion.external_version,
      payloadDigest: body.assertion.payload_digest,
      observedAt: new Date(body.assertion.observed_at),
      receivedAt: now,
    }
    const reconciliationInput = {
      id: body.id,
      exchangeId,
      assertionId: body.assertion.id,
      localVersion: body.local_version,
      createdAt: now,
      items: body.items.map((item) => ({
        key: item.key,
        localDigest: item.local_digest,
        externalDigest: item.external_digest,
      })),
    }
    const reconciliation = ReconciliationRunEntity.create(reconciliationInput)
    if (reconciliation instanceof Error) {
      throw new SystemIntegrationInvalidError(reconciliation)
    }
    const after = StableSystemAuditJsonValue.create(systemReconciliationRunResponse(reconciliation))
    if (after === null || after instanceof Error) {
      throw new SystemIntegrationUnavailableError(after)
    }
    const event = createAuditEvent(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: SYSTEM_AUDIT_ACTIONS.systemIntegrationReconciliationRecorded,
      targetType: "system:integration_reconciliation",
      targetId: reconciliation.id,
      outcome: "succeeded",
      reasonCode: reconciliation.status === "mismatched" ? "semantic_difference" : null,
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
    const reconcileIntegrationExchange = new ReconcileIntegrationExchange(context, {
      reconciliations: new OpenAuditedReconciliations(
        context,
        auditRepository.prepareAppend(event),
      ),
    })
    const result = await reconcileIntegrationExchange.execute({
      assertion: assertionInput,
      reconciliation: reconciliationInput,
    })
    if (result instanceof Error) {
      throw new SystemIntegrationInvalidError(result)
    }
    if (result.kind === "conflict") {
      throw new SystemIntegrationConflictError()
    }
    if (result.kind === "unavailable") {
      throw new SystemIntegrationUnavailableError(result.cause)
    }
    return context.json({ reconciliation: systemReconciliationRunResponse(result.run) }, 201)
  },
)
