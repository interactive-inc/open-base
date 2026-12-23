import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemPrincipalRepository } from "@open-base/core/system/identity/infrastructure/repositories/system-principal.repository"
import { authorizeSystemOperation } from "@/api/http/system/authorize-system-operation"
import {
  SystemForbiddenError,
  SystemInvalidSessionError,
  SystemPrincipalConflictError,
  SystemPrincipalInvalidError,
  SystemPrincipalNotFoundError,
  SystemPrincipalUnavailableError,
} from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { systemPrincipalResponse } from "@/api/http/system/system-principal-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const zAccountId = z.uuid().lowercase().brand<"AccountId">()

const params = z.object({ principalId: z.string().regex(/^\S{1,255}$/) }).strict()

// @authorization permission iam:read - 指定Principal分類を読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", params),
  async (context) => {
    if (!authorizeSystemOperation(context.var.permissions, "iam:read", context.var.now())) {
      throw new SystemForbiddenError()
    }
    const systemPrincipalRepository = new SystemPrincipalRepository(context)
    const principal = await systemPrincipalRepository.find({
      principalId: context.req.valid("param").principalId,
    })
    if (principal instanceof Error) {
      throw new SystemPrincipalUnavailableError(principal)
    }
    if (principal === null) {
      throw new SystemPrincipalNotFoundError()
    }

    return context.json({ principal: systemPrincipalResponse(principal) }, 200)
  },
)

// @authorization permission iam:write - step-up、expected revision、対象Accountの全permission保持を満たす名称変更だけを許す
export const PATCH = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator("param", params),
  zValidator(
    "json",
    z
      .object({
        name: z.string().trim().min(1).max(200),
        expected_revision: z.number().int().min(1),
        reason: z.string().trim().min(1).max(200),
      })
      .strict(),
  ),
  async (context) => {
    const now = context.var.now()
    if (!authorizeSystemOperation(context.var.permissions, "iam:write", now)) {
      throw new SystemForbiddenError()
    }
    const actorAccountId = zAccountId.safeParse(context.var.userId)
    if (!actorAccountId.success) {
      throw new SystemInvalidSessionError()
    }
    const body = context.req.valid("json")
    const repository = new SystemPrincipalRepository(context)
    const current = await repository.find({ principalId: context.req.valid("param").principalId })
    if (current instanceof Error) {
      throw new SystemPrincipalUnavailableError(current)
    }
    if (current === null) {
      throw new SystemPrincipalNotFoundError()
    }
    if (current.revision !== body.expected_revision) {
      throw new SystemPrincipalConflictError()
    }
    const changed = current.withName(body.name, now)
    if (changed instanceof Error) {
      throw new SystemPrincipalInvalidError(changed)
    }
    const before = StableSystemAuditJsonValue.create(systemPrincipalResponse(current))
    const after = StableSystemAuditJsonValue.create(systemPrincipalResponse(changed))
    if (before === null || after === null || before instanceof Error || after instanceof Error) {
      throw new SystemPrincipalUnavailableError(
        before === null || before instanceof Error ? before : after,
      )
    }
    const event = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemPrincipalRenamed" }).value,
      targetType: "system:principal",
      targetId: changed.id,
      outcome: "succeeded",
      reasonCode: body.reason,
      authorizationJson: null,
      beforeJson: before.toString(),
      afterJson: after.toString(),
      metadataJson: null,
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemPrincipalUnavailableError(event)
    }
    const systemPrincipalRepository = new SystemPrincipalRepository(context)
    const auditRepository = new SystemAuditWriter(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const update = await systemPrincipalRepository.update(
      actorAccountId.data,
      changed,
      body.expected_revision,
      auditStatements,
    )
    if (update instanceof Error) {
      throw new SystemPrincipalUnavailableError(update)
    }
    if (update === "not_found") {
      throw new SystemPrincipalNotFoundError()
    }
    if (update === "conflict") {
      throw new SystemPrincipalConflictError()
    }
    if (update === "forbidden") {
      throw new SystemForbiddenError()
    }

    return context.json({ principal: systemPrincipalResponse(changed) }, 200)
  },
)
