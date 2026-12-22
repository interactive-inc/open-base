/** /system/identity-sessions */
import { readSystemSessionMaxLifetimeMilliseconds } from "@open-base/core/system/identity/lib/auth/read-system-session-max-lifetime"
import {
  SystemIdentityLoginDeniedError,
  SystemIdentityLoginUnavailableError,
} from "@/lib/system/errors"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { IssueSystemIdentitySession } from "@open-base/core/system/identity/application/auth/issue-system-identity-session"
import { SystemIdentityLoginAuditAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-identity-login-audit.adapter"
import { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"
import { RecordSystemIdentityLoginTokenAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/record-system-identity-login-token.adapter"
import { SystemIdentityLoginAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-identity-login.adapter"
import { SystemIdentityVerificationKeyAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-identity-verification-key.adapter"
import { SystemSessionRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-session.repository"
import { SystemAccessTokenIssuer } from "@open-base/core/system/identity/lib/auth/system-access-token-issuer"
import { SystemIdentityTokenVerifier } from "@open-base/core/system/identity/lib/auth/system-identity-token-verifier"
import { SystemSessionMaterialService } from "@open-base/core/system/identity/lib/auth/system-session-material-service"
import { IssueSystemSession } from "@open-base/core/system/identity/application/auth/issue-system-session"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization public - 外部Identity token自体をcredentialとしてSystem Sessionへ交換する
export const POST = systemFactory.createHandlers(
  zValidator("json", z.object({ token: z.string().min(1).max(4_096) })),
  async (context) => {
    const issuer = context.env.IDENTITY_ISSUER
    const audience = context.env.IDENTITY_AUDIENCE
    const sessionMaxLifetimeMilliseconds = readSystemSessionMaxLifetimeMilliseconds(
      context.env.SYSTEM_SESSION_MAX_LIFETIME_SECONDS,
    )
    if (
      sessionMaxLifetimeMilliseconds instanceof Error ||
      issuer === undefined ||
      issuer.length === 0 ||
      audience === undefined ||
      audience.length === 0
    ) {
      throw new SystemIdentityLoginUnavailableError()
    }

    const tokenVerifier = new SystemIdentityTokenVerifier({
      excludedAudience: context.env.SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE,
    })
    const loginTokenAdapter = new RecordSystemIdentityLoginTokenAdapter(context)
    const identityLoginAdapter = new SystemIdentityLoginAdapter(context)
    const accountRepository = new SystemAccountRepository(context)
    const sessionRepository = new SystemSessionRepository(context)
    const materialService = new SystemSessionMaterialService()
    const accessTokenIssuer = new SystemAccessTokenIssuer(context.env.JWT_SECRET ?? "")
    const sessionIssuer = new IssueSystemSession(context, {
      accountRepository,
      sessionRepository,
      materialService,
      accessTokenIssuer,
      sessionTtlMilliseconds: Number(context.env.SYSTEM_SESSION_TTL_SECONDS ?? 604_800) * 1_000,
      sessionMaxLifetimeMilliseconds,
    })
    const loginAuditAdapter = new SystemIdentityLoginAuditAdapter(context)
    const systemIdentityVerificationKeyAdapter = new SystemIdentityVerificationKeyAdapter(context)
    const verificationKeyAdapter = systemIdentityVerificationKeyAdapter.forIdentity({
      jwks: context.env.IDENTITY_JWKS,
      issuer,
    })
    const issueSystemIdentitySession = new IssueSystemIdentitySession(context, {
      identityIssuer: issuer,
      identityAudience: audience,
      verificationKeyAdapter,
      tokenVerifier,
      loginTokenAdapter,
      identityLoginAdapter,
      sessionIssuer,
      loginAuditAdapter,
    })
    const result = await issueSystemIdentitySession.execute({
      token: context.req.valid("json").token,
      now: context.var.now(),
    })
    if (result.kind === "unavailable") {
      throw new SystemIdentityLoginUnavailableError()
    }
    if (result.kind === "rejected") {
      throw new SystemIdentityLoginDeniedError()
    }

    return context.json(
      {
        account_id: result.accountId,
        access_token: result.accessToken,
        refresh_token: result.refreshToken,
        session_id: result.sessionId,
        expires_at: result.expiresAt.toISOString(),
      },
      201,
    )
  },
)
