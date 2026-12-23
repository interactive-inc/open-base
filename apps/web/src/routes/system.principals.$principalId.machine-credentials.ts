import { createAuditEvent } from "@open-base/core/system/audit/lib/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/system-audit-action"
import { SystemMachineCredentialEntity } from "@open-base/core/system/identity/domain/entities/system-machine-credential.entity"
import { zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemMachineCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/system-machine-credential.repository"
import { SystemPrincipalRepository } from "@open-base/core/system/identity/infrastructure/repositories/system-principal.repository"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/system-principal-secret-service"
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
    const auditRepository = new SystemAuditWriter(context)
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

function systemMachineCredentialResponse(credential: SystemMachineCredentialEntity) {
  return {
    id: credential.id,
    principal_id: credential.principalId,
    name: credential.name,
    status: credential.status,
    created_at: credential.createdAt.toISOString(),
    updated_at: credential.updatedAt.toISOString(),
    expires_at: credential.expiresAt?.toISOString() ?? null,
    last_used_at: credential.lastUsedAt?.toISOString() ?? null,
    revoked_at: credential.revokedAt?.toISOString() ?? null,
  }
}
