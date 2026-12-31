import { SystemOperationGuard } from "@/api/http/system/system-operation-guard"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { SystemPrincipalEntity } from "@open-base/core/system/identity/domain/entities/system-principal.entity"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemPrincipalRepository } from "@open-base/core/system/identity/infrastructure/repositories/system-principal.repository"
import { authorizeSystemOperation } from "@/api/http/system/authorize-system-operation"
import {
  SystemForbiddenError,
  SystemPrincipalConflictError,
  SystemPrincipalInvalidError,
  SystemPrincipalUnavailableError,
} from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { systemPrincipalResponse } from "@/api/http/system/system-principal-response"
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

  await new SystemOperationGuard(context).check("iam:read")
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
    const accountId = new AccountIdValue({ value: crypto.randomUUID() }).value
    const body = context.req.valid("json")
    const principal = SystemPrincipalEntity.create({
      id: crypto.randomUUID(),
      accountId,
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
    const event = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemPrincipalCreated" }).value,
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
    const auditRepository = new SystemAuditWriter(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const creation = await systemPrincipalRepository.create(
      principal,
      auditStatements,
      await new SystemOperationGuard(context).prepare("iam:write"),
    )
    if (creation instanceof Error) {
      throw new SystemPrincipalUnavailableError(creation)
    }
    if (creation === "forbidden") {
      throw new SystemForbiddenError()
    }
    if (creation === "conflict") {
      throw new SystemPrincipalConflictError()
    }

    return context.json({ principal: systemPrincipalResponse(principal) }, 201)
  },
)
