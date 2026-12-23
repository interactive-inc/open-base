import { createAuditEvent } from "@open-base/core/system/audit/lib/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/system-audit-action"
import { SystemDeliveryEntity } from "@open-base/core/system/delivery/domain/entities/system-delivery.entity"
import { zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemDeliveryRepository } from "@open-base/core/system/delivery/infrastructure/repositories/system-delivery.repository"
import { authorizeSystemOperation } from "@/api/http/system/authorize-system-operation"
import {
  SystemDeliveryConflictError,
  SystemDeliveryInvalidError,
  SystemDeliveryNotFoundError,
  SystemDeliveryUnavailableError,
  SystemForbiddenError,
} from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const requestBody = z
  .object({
    max_attempts: z.number().int().min(1).max(100),
    available_at: z.iso.datetime({ offset: true }),
    reason: z.string().trim().min(1).max(200),
  })
  .strict()

// @authorization permission batch:write system:admin - step-up後にdead letterを一度だけjobへ再投入する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator("param", z.object({ deadLetterId: z.string().regex(/^\S{1,255}$/) }).strict()),
  zValidator("json", requestBody),
  async (context) => {
    const now = context.var.now()
    if (
      !authorizeSystemOperation(context.var.permissions, "batch:write", now) ||
      !authorizeSystemOperation(context.var.permissions, "system:admin", now)
    ) {
      throw new SystemForbiddenError()
    }
    const accountId = zAccountId.safeParse(context.var.userId)
    if (!accountId.success) {
      throw new SystemDeliveryUnavailableError(accountId.error)
    }
    const repository = new SystemDeliveryRepository(context)
    const deadLetterId = context.req.valid("param").deadLetterId
    const deadLetter = await repository.findDeadLetter(deadLetterId)
    if (deadLetter instanceof Error) {
      throw new SystemDeliveryUnavailableError(deadLetter)
    }
    if (deadLetter === null) {
      throw new SystemDeliveryNotFoundError()
    }
    if (deadLetter.sourceType !== "inbox") {
      const source = await repository.find(deadLetter.sourceType, deadLetter.sourceId)
      if (source instanceof Error) {
        throw new SystemDeliveryUnavailableError(source)
      }
      if (source === null) {
        throw new SystemDeliveryNotFoundError()
      }
      if (source.handlerKey !== null) {
        throw new SystemForbiddenError()
      }
    }
    if (deadLetter.requeuedJobId !== null) {
      return context.json({ job_id: deadLetter.requeuedJobId, replayed: true }, 200)
    }
    const body = context.req.valid("json")
    const job = SystemDeliveryEntity.create({
      id: crypto.randomUUID(),
      kind: "job",
      operationKey: `system.dead_letter.reprocess.${deadLetter.sourceType}`,
      payloadDigest: deadLetter.payloadDigest,
      idempotencyKey: `dead-letter:${deadLetter.id}`,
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
    if (job instanceof Error) {
      throw new SystemDeliveryInvalidError(job)
    }
    const before = StableSystemAuditJsonValue.create(systemDeadLetterResponse(deadLetter))
    const after = StableSystemAuditJsonValue.create({
      ...systemDeadLetterResponse(deadLetter),
      requeued_job_id: job.id,
      requeued_at: now.toISOString(),
    })
    if (before === null || after === null || before instanceof Error || after instanceof Error) {
      throw new SystemDeliveryUnavailableError(
        before === null || before instanceof Error ? before : after,
      )
    }
    const event = createAuditEvent(context.var.uuid(), {
      actorAccountId: accountId.data,
      action: SYSTEM_AUDIT_ACTIONS.systemDeadLetterRequeued,
      targetType: "system:dead_letter",
      targetId: deadLetter.id,
      outcome: "succeeded",
      reasonCode: body.reason,
      authorizationJson: null,
      beforeJson: before.toString(),
      afterJson: after.toString(),
      metadataJson: null,
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemDeliveryUnavailableError(event)
    }
    const auditRepository = new SystemAuditWriter(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const result = await repository.requeueDeadLetter(
      deadLetter.id,
      job,
      accountId.data,
      auditStatements,
    )
    if (result instanceof Error) {
      throw new SystemDeliveryUnavailableError(result)
    }
    if (result === "not_found") {
      throw new SystemDeliveryNotFoundError()
    }
    if (result === "conflict") {
      throw new SystemDeliveryConflictError()
    }
    return context.json(
      { job_id: result.jobId, replayed: result.status === "replayed" },
      result.status === "replayed" ? 200 : 201,
    )
  },
)

type SystemDeadLetterResponseSource = Readonly<{
  id: string
  sourceType: string
  sourceId: string
  payloadDigest: string
  reasonCode: string
  attempt: number
  recordedAt: Date
  requeuedJobId: string | null
  requeuedAt: Date | null
}>

function systemDeadLetterResponse(deadLetter: SystemDeadLetterResponseSource) {
  return {
    id: deadLetter.id,
    source_type: deadLetter.sourceType,
    source_id: deadLetter.sourceId,
    payload_digest: deadLetter.payloadDigest,
    reason_code: deadLetter.reasonCode,
    attempt: deadLetter.attempt,
    recorded_at: deadLetter.recordedAt.toISOString(),
    requeued_job_id: deadLetter.requeuedJobId,
    requeued_at: deadLetter.requeuedAt?.toISOString() ?? null,
  }
}
