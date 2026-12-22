import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { SystemMachineCredentialEntity } from "@open-base/core/system/identity/domain/entities/system-machine-credential.entity"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemMachineCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/iam/system-machine-credential.repository"
import { SystemPrincipalRepository } from "@open-base/core/system/identity/infrastructure/repositories/iam/system-principal.repository"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"
import { authorizeSystemOperation } from "@/lib/system/authorization/authorize-system-operation"
import {
  SystemForbiddenError,
  SystemInvalidSessionError,
  SystemPrincipalConflictError,
  SystemPrincipalInvalidError,
  SystemPrincipalNotFoundError,
  SystemPrincipalUnavailableError,
} from "@/lib/system/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { systemMachineCredentialResponse } from "@/lib/system/responses/system-machine-credential-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const params = z.object({ principalId: z.string().regex(/^\S{1,255}$/) }).strict()

// @authorization permission iam:read - raw secretを含まない機械credential metadataを読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", params),
  async (context) => {
    if (!authorizeSystemOperation(context.var.permissions, "iam:read", context.var.now())) {
      throw new SystemForbiddenError()
    }
    const principalId = context.req.valid("param").principalId
    const systemPrincipalRepository = new SystemPrincipalRepository(context)
    const principal = await systemPrincipalRepository.find({
      principalId,
    })
    if (principal instanceof Error) {
      throw new SystemPrincipalUnavailableError(principal)
    }
    if (principal === null) {
      throw new SystemPrincipalNotFoundError()
    }
    const systemMachineCredentialRepository = new SystemMachineCredentialRepository(context)
    const credentials = await systemMachineCredentialRepository.findMany(principalId)
    if (credentials instanceof Error) {
      throw new SystemPrincipalUnavailableError(credentials)
    }

    return context.json({ credentials: credentials.map(systemMachineCredentialResponse) }, 200)
  },
)

// @authorization permission iam:write - step-up後、対象Accountの全permissionを持つactorだけが機械credentialを発行しraw secretを一度だけ返す
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator("param", params),
  zValidator(
    "json",
    z
      .object({
        name: z.string().trim().min(1).max(200),
        expires_at: z.iso.datetime({ offset: true }).nullable(),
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
    const principalId = context.req.valid("param").principalId
    const systemPrincipalRepository = new SystemPrincipalRepository(context)
    const principal = await systemPrincipalRepository.find({
      principalId,
    })
    if (principal instanceof Error) {
      throw new SystemPrincipalUnavailableError(principal)
    }
    if (principal === null) {
      throw new SystemPrincipalNotFoundError()
    }
    if (principal.kind === "human") {
      throw new SystemPrincipalInvalidError()
    }

    const body = context.req.valid("json")
    const expiresAt = body.expires_at === null ? null : new Date(body.expires_at)
    const material = new SystemPrincipalSecretService()
    const rawSecret = material.generateRawSecret()
    if (rawSecret instanceof Error) {
      throw new SystemPrincipalUnavailableError(rawSecret)
    }
    const secretHash = await material.hashRawSecret(rawSecret)
    if (secretHash instanceof Error) {
      throw new SystemPrincipalUnavailableError(secretHash)
    }
    const credential = SystemMachineCredentialEntity.create({
      id: crypto.randomUUID(),
      principalId,
      name: body.name,
      secretHash,
      status: "active",
      createdAt: now,
      updatedAt: now,
      expiresAt,
      lastUsedAt: null,
      revokedAt: null,
    })
    if (credential instanceof Error) {
      throw new SystemPrincipalInvalidError(credential)
    }
    const after = StableSystemAuditJsonValue.create(systemMachineCredentialResponse(credential))
    if (after === null || after instanceof Error) {
      throw new SystemPrincipalUnavailableError(after)
    }
    const event = createAuditEvent(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: SYSTEM_AUDIT_ACTIONS.authMachineCredentialCreated,
      targetType: "system:machine_credential",
      targetId: credential.id,
      outcome: "succeeded",
      reasonCode: body.reason,
      authorizationJson: null,
      beforeJson: null,
      afterJson: after.toString(),
      metadataJson: null,
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemPrincipalUnavailableError(event)
    }
    const systemMachineCredentialRepository = new SystemMachineCredentialRepository(context)
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const creation = await systemMachineCredentialRepository.create(
      actorAccountId.data,
      credential,
      auditStatements,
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

    return context.json(
      { credential: systemMachineCredentialResponse(credential), secret: rawSecret },
      201,
    )
  },
)
