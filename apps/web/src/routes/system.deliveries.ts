import { SystemInboxRepository } from "@open-base/core/system/delivery/infrastructure/repositories/events/system-inbox.repository"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { SystemDeliveryEntity } from "@open-base/core/system/delivery/domain/entities/system-delivery.entity"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemDeliveryRepository } from "@open-base/core/system/delivery/infrastructure/repositories/events/system-delivery.repository"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/lib/access/system-feature-permission"
import { authorizeSystemOperation } from "@/lib/system/authorization/authorize-system-operation"
import {
  SystemDeliveryConflictError,
  SystemDeliveryInvalidError,
  SystemDeliveryUnavailableError,
  SystemForbiddenError,
} from "@/lib/system/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { systemDeliveryResponse } from "@/lib/system/responses/system-delivery-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const deliveryBase = {
  id: z.uuid().lowercase(),
  payload_digest: z.string().regex(/^[0-9a-f]{64}$/),
  idempotency_key: z.string().regex(/^\S{1,255}$/),
}

const createBody = z.discriminatedUnion("kind", [
  z
    .object({
      ...deliveryBase,
      kind: z.literal("job"),
      operation_key: z.string().regex(/^[a-z][a-z0-9_.:-]{0,199}$/),
      max_attempts: z.number().int().min(1).max(100),
      available_at: z.iso.datetime({ offset: true }),
    })
    .strict(),
  z
    .object({
      ...deliveryBase,
      kind: z.literal("outbox"),
      topic: z.string().regex(/^[a-z][a-z0-9_.:-]{0,199}$/),
      source_context: z.string().regex(/^[a-z][a-z0-9_-]{0,99}$/),
      source_kind: z.string().regex(/^[a-z][a-z0-9_-]{0,99}$/),
      source_id: z.string().regex(/^\S{1,255}$/),
      source_version: z.string().regex(/^\S{1,255}$/),
      max_attempts: z.number().int().min(1).max(100),
      available_at: z.iso.datetime({ offset: true }),
    })
    .strict(),
  z
    .object({
      ...deliveryBase,
      kind: z.literal("inbox"),
      source_key: z.string().regex(/^[a-z][a-z0-9_.:-]{0,199}$/),
      external_message_id: z.string().regex(/^\S{1,512}$/),
      received_at: z.iso.datetime({ offset: true }),
    })
    .strict(),
])

// @authorization permission batch:view - jobとoutboxのlifecycle metadataを読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "query",
    z
      .object({
        kind: z.enum(["job", "outbox"]),
        status: z.enum(["queued", "leased", "succeeded", "dead_letter"]).optional(),
      })
      .strict(),
  ),
  async (context) => {
    if (
      !authorizeSystemOperation(
        context.var.permissions,
        SystemFeaturePermission.BATCH_VIEW.key,
        context.var.now(),
      )
    ) {
      throw new SystemForbiddenError()
    }
    const query = context.req.valid("query")
    const systemDeliveryRepository = new SystemDeliveryRepository(context)
    const deliveries = await systemDeliveryRepository.findMany(query.kind, query.status ?? null)
    if (deliveries instanceof Error) {
      throw new SystemDeliveryUnavailableError(deliveries)
    }
    return context.json({ deliveries: deliveries.map(systemDeliveryResponse) }, 200)
  },
)

// @authorization permission batch:write - digest参照だけを持つjob・outbox・inboxを冪等登録する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("json", createBody),
  async (context) => {
    const body = context.req.valid("json")
    const now = context.var.now()
    const permission = body.kind === "job" ? "batch:write" : "integration:write"
    if (!authorizeSystemOperation(context.var.permissions, permission, now)) {
      throw new SystemForbiddenError()
    }
    const accountId = zAccountId.safeParse(context.var.userId)
    if (!accountId.success) {
      throw new SystemDeliveryUnavailableError(accountId.error)
    }

    if (body.kind === "inbox") {
      const metadata = StableSystemAuditJsonValue.create({
        source_key: body.source_key,
        external_message_id: body.external_message_id,
        payload_digest: body.payload_digest,
      })
      if (metadata === null || metadata instanceof Error) {
        throw new SystemDeliveryUnavailableError(metadata)
      }
      const event = createAuditEvent(context.var.uuid(), {
        actorAccountId: accountId.data,
        action: SYSTEM_AUDIT_ACTIONS.systemInboxAccepted,
        targetType: "system:inbox_message",
        targetId: body.id,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: null,
        beforeJson: null,
        afterJson: metadata.toString(),
        metadataJson: null,
        occurredAt: now,
      })
      if (event instanceof Error) {
        throw new SystemDeliveryUnavailableError(event)
      }
      const auditRepository = new SystemAuditEventRepository(context)
      const auditStatements = auditRepository.prepareAppend(event)
      const inboxRepository = new SystemInboxRepository(context)
      const result = await inboxRepository.acceptInbox(
        {
          id: body.id,
          sourceKey: body.source_key,
          externalMessageId: body.external_message_id,
          payloadDigest: body.payload_digest,
          receivedAt: new Date(body.received_at),
        },
        auditStatements,
      )
      if (result instanceof Error) {
        throw new SystemDeliveryUnavailableError(result)
      }
      if (result === "conflict") {
        throw new SystemDeliveryConflictError()
      }
      return context.json(
        { id: result.message.id, kind: body.kind, replayed: result.status === "replayed" },
        result.status === "replayed" ? 200 : 201,
      )
    }

    const repository = new SystemDeliveryRepository(context)
    const replay = await repository.replay({
      kind: body.kind,
      operationKey: body.kind === "job" ? body.operation_key : body.topic,
      idempotencyKey: body.idempotency_key,
      payloadDigest: body.payload_digest,
      handlerKey: null,
    })
    if (replay instanceof Error) {
      throw new SystemDeliveryUnavailableError(replay)
    }
    if (replay === "conflict") {
      throw new SystemDeliveryConflictError()
    }
    if (replay !== null) {
      return context.json(
        { delivery: systemDeliveryResponse(replay.delivery), replayed: true },
        200,
      )
    }

    const delivery = SystemDeliveryEntity.create({
      id: body.id,
      kind: body.kind,
      operationKey: body.kind === "job" ? body.operation_key : body.topic,
      payloadDigest: body.payload_digest,
      idempotencyKey: body.idempotency_key,
      status: "queued",
      attempt: 0,
      maxAttempts: body.max_attempts,
      availableAt: new Date(body.available_at),
      leaseAccountId: null,
      leaseTokenHash: null,
      leaseExpiresAt: null,
      lastErrorCode: null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    })
    if (delivery instanceof Error) {
      throw new SystemDeliveryInvalidError(delivery)
    }
    const after = StableSystemAuditJsonValue.create(systemDeliveryResponse(delivery))
    if (after === null || after instanceof Error) {
      throw new SystemDeliveryUnavailableError(after)
    }
    const event = createAuditEvent(context.var.uuid(), {
      actorAccountId: accountId.data,
      action:
        body.kind === "job"
          ? SYSTEM_AUDIT_ACTIONS.systemJobQueued
          : SYSTEM_AUDIT_ACTIONS.systemOutboxQueued,
      targetType: body.kind === "job" ? "system:job" : "system:outbox_message",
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
      throw new SystemDeliveryUnavailableError(event)
    }
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const result = await repository.create(
      delivery,
      accountId.data,
      body.kind === "outbox"
        ? {
            topic: body.topic,
            sourceContext: body.source_context,
            sourceKind: body.source_kind,
            sourceId: body.source_id,
            sourceVersion: body.source_version,
          }
        : null,
      auditStatements,
    )
    if (result instanceof Error) {
      throw new SystemDeliveryUnavailableError(result)
    }
    if (result === "conflict") {
      throw new SystemDeliveryConflictError()
    }
    return context.json(
      { delivery: systemDeliveryResponse(result.delivery), replayed: result.status === "replayed" },
      result.status === "replayed" ? 200 : 201,
    )
  },
)
