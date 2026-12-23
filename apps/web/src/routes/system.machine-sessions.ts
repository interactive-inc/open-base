import { createContext } from "@open-base/core/lib/database/create-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/system-audit-action"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { LoginRateLimitAdapter } from "@open-base/core/system/identity/infrastructure/adapters/login-rate-limit.adapter"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemMachineCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/system-machine-credential.repository"
import { SystemAccessTokenIssuer } from "@open-base/core/system/identity/lib/system-access-token-issuer"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/system-principal-secret-service"
import {
  SystemAuthenticationRateLimitedError,
  SystemCredentialsInvalidError,
  SystemPrincipalUnavailableError,
} from "@/api/http/system/errors"
import { zValidator } from "@hono/zod-validator"
import { machineSessionFactory } from "@/api/http/system/system-factory"
import { z } from "zod"

// @authorization public - bodyの機械credentialを検証して短命access tokenだけを発行する
export const POST = machineSessionFactory.createHandlers(
  zValidator(
    "json",
    z
      .object({
        credential_id: z.string().regex(/^\S{1,255}$/),
        secret: z.string().regex(/^[0-9a-f]{64}$/),
      })
      .strict(),
  ),
  async (context) => {
    const database = context.env.DB
    const now = new Date(context.env.NOW ?? Date.now())
    if (database === undefined || !Number.isSafeInteger(now.getTime())) {
      throw new SystemPrincipalUnavailableError()
    }
    const systemContext = createContext({ env: { DB: database }, var: context.var }, () => now)
    const body = context.req.valid("json")
    const rateLimit = new LoginRateLimitAdapter(systemContext)
    const gate = await rateLimit.recordAndCheck({
      identifier: body.credential_id,
      ip: context.req.header("CF-Connecting-IP") ?? null,
      now: now.getTime(),
    })
    if (gate.limited) {
      throw new SystemAuthenticationRateLimitedError()
    }
    const systemPrincipalSecretService = new SystemPrincipalSecretService()
    const secretHash = await systemPrincipalSecretService.hashRawSecret(body.secret)
    if (secretHash instanceof Error) {
      throw new SystemPrincipalUnavailableError(secretHash)
    }
    const metadata = StableSystemAuditJsonValue.create({
      client_ip: context.req.header("CF-Connecting-IP") ?? null,
      transport: "system.machine_sessions",
    })
    if (metadata === null || metadata instanceof Error) {
      throw new SystemPrincipalUnavailableError(metadata)
    }
    const systemMachineCredentialRepository = new SystemMachineCredentialRepository(systemContext)
    const authentication = await systemMachineCredentialRepository.authenticate(
      body.credential_id,
      secretHash,
      now,
      (accountId) => {
        const event = createAuditEvent(systemContext.var.uuid(), {
          actorAccountId: accountId,
          action: SYSTEM_AUDIT_ACTIONS.authMachineTokenIssued,
          targetType: "system:machine_credential",
          targetId: body.credential_id,
          outcome: "succeeded",
          reasonCode: null,
          authorizationJson: null,
          beforeJson: null,
          afterJson: null,
          metadataJson: metadata.toString(),
          occurredAt: now,
        })
        if (event instanceof Error) {
          return event
        }
        const auditRepository = new SystemAuditWriter(systemContext)
        return auditRepository.prepareAppend(event)
      },
    )
    if (authentication instanceof Error) {
      throw new SystemPrincipalUnavailableError(authentication)
    }
    if (authentication.kind === "rejected") {
      throw new SystemCredentialsInvalidError()
    }

    await rateLimit.resetForIdentifier({ identifier: body.credential_id })
    const systemAccessTokenIssuer = new SystemAccessTokenIssuer(context.env.JWT_SECRET ?? "")
    const accessToken = await systemAccessTokenIssuer.issue({
      accountId: authentication.accountId,
      tokenVersion: authentication.tokenVersion,
      machineCredentialId: authentication.credentialId,
      now,
    })
    if (accessToken instanceof Error) {
      throw new SystemPrincipalUnavailableError(accessToken)
    }

    return context.json(
      {
        account_id: authentication.accountId,
        access_token: accessToken,
        token_type: "Bearer" as const,
      },
      201,
    )
  },
)
