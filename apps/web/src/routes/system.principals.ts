import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { SystemPrincipalEntity } from "@open-base/core/system/identity/domain/entities/system-principal.entity"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemPrincipalRepository } from "@open-base/core/system/identity/infrastructure/repositories/iam/system-principal.repository"
import { authorizeSystemOperation } from "@/lib/system/authorization/authorize-system-operation"
import {
  SystemForbiddenError,
  SystemPrincipalConflictError,
  SystemPrincipalInvalidError,
  SystemPrincipalUnavailableError,
} from "@/lib/system/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { systemPrincipalResponse } from "@/lib/system/responses/system-principal-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const createBody = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("agent"), name: z.string().trim().min(1).max(200) }).strict(),
  z.object({ kind: z.literal("service"), name: z.string().trim().min(1).max(200) }).strict(),
  z
    .object({
      kind: z.literal("connector"),
      name: z.string().trim().min(1).max(200),
      connector_id: z.uuid().lowercase(),
    })
    .strict(),
])

// @authorization permission iam:read - Accountと独立したPrincipal分類を読む
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  if (!authorizeSystemOperation(context.var.permissions, "iam:read", context.var.now())) {
    throw new SystemForbiddenError()
  }
  const systemPrincipalRepository = new SystemPrincipalRepository(context)
  const principals = await systemPrincipalRepository.findMany()
  if (principals instanceof Error) {
    throw new SystemPrincipalUnavailableError(principals)
  }

  return context.json({ principals: principals.map(systemPrincipalResponse) }, 200)
})

// @authorization permission iam:write - step-up後に非Human Principalと専用Accountを原子的に作る
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator("json", createBody),
  async (context) => {
    const now = context.var.now()
    if (!authorizeSystemOperation(context.var.permissions, "iam:write", now)) {
      throw new SystemForbiddenError()
    }
    const accountId = zAccountId.safeParse(crypto.randomUUID())
    if (!accountId.success) {
      throw new SystemPrincipalUnavailableError(accountId.error)
    }
    const body = context.req.valid("json")
    const principal = SystemPrincipalEntity.create({
      id: crypto.randomUUID(),
      accountId: accountId.data,
      kind: body.kind,
      name: body.name,
      connectorId: body.kind === "connector" ? body.connector_id : null,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    })
    if (principal instanceof Error) {
      throw new SystemPrincipalInvalidError(principal)
    }
    const after = StableSystemAuditJsonValue.create(systemPrincipalResponse(principal))
    if (after === null || after instanceof Error) {
      throw new SystemPrincipalUnavailableError(after)
    }
    const event = createAuditEvent(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: SYSTEM_AUDIT_ACTIONS.systemPrincipalCreated,
      targetType: "system:principal",
      targetId: principal.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: after.toString(),
      metadataJson: null,
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemPrincipalUnavailableError(event)
    }
    const systemPrincipalRepository = new SystemPrincipalRepository(context)
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const creation = await systemPrincipalRepository.create(principal, auditStatements)
    if (creation instanceof Error) {
      throw new SystemPrincipalUnavailableError(creation)
    }
    if (creation === "conflict") {
      throw new SystemPrincipalConflictError()
    }

    return context.json({ principal: systemPrincipalResponse(principal) }, 201)
  },
)
