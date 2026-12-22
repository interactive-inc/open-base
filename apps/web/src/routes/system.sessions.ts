/** /system/sessions */
import { SystemTotpCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-totp-credential.repository"
import { createContext } from "@open-base/core/lib/database/create-context"
import {
  SystemAuthenticationRateLimitedError,
  SystemCredentialsInvalidError,
  SystemInvalidSessionError,
  SystemSessionUnavailableError,
  SystemTotpCodeRequiredError,
} from "@/lib/system/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { readSystemSessionMaxLifetimeMilliseconds } from "@open-base/core/system/identity/lib/auth/read-system-session-max-lifetime"
import { IssueSystemSession } from "@open-base/core/system/identity/application/auth/issue-system-session"
import { VerifySystemTotpFactor } from "@open-base/core/system/identity/application/auth/verify-system-totp-factor"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { RevokeSystemSession } from "@open-base/core/system/identity/application/auth/revoke-system-session"
import { RotateSystemSession } from "@open-base/core/system/identity/application/auth/rotate-system-session"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemAccessTokenIssuer } from "@open-base/core/system/identity/lib/auth/system-access-token-issuer"
import { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"
import { SystemSessionMaterialService } from "@open-base/core/system/identity/lib/auth/system-session-material-service"
import { SystemSessionRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-session.repository"
import { decoySystemPasswordHash } from "@open-base/core/system/identity/lib/auth/decoy-system-password-hash"
import { LoginRateLimitAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/login-rate-limit.adapter"
import { passwordHashNeedsRehash } from "@open-base/core/system/identity/lib/auth/password-hash-needs-rehash"
import { SystemPasswordLoginAuditAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-password-login-audit.adapter"
import { SystemPasswordCredentialAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-password-credential.adapter"
import { verifySystemPassword } from "@open-base/core/system/identity/lib/auth/verify-system-password"
import { zValidator } from "@hono/zod-validator"
import { sessionFactory } from "@/lib/system/request-environment/system-factory"
import { z } from "zod"

// @authorization public - password credentialを検証しcanonical opaque Sessionを発行する
export const POST = sessionFactory.createHandlers(
  zValidator(
    "json",
    z.object({
      subject: z
        .string()
        .trim()
        .toLowerCase()
        .email()
        .min(1)
        .max(255)
        .regex(/^[\x20-\x7e]+$/)
        .brand<"IdentitySubject">(),
      password: z.string().min(1).max(200),
      /** 二段階認証が有効な Account だけが必要とする、認証アプリのコードか復旧コード。 */
      totp_code: z.string().trim().min(6).max(32).optional(),
    }),
  ),
  async (context) => {
    const database = context.env?.DB
    const pepper = context.env?.PEPPER_SECRET
    if (database === undefined || pepper === undefined || pepper.length === 0) {
      throw new SystemSessionUnavailableError()
    }

    const now = new Date(context.env.NOW ?? Date.now())
    const sessionTtlMilliseconds = Number(context.env.SYSTEM_SESSION_TTL_SECONDS ?? 604_800) * 1_000
    const sessionMaxLifetimeMilliseconds = readSystemSessionMaxLifetimeMilliseconds(
      context.env.SYSTEM_SESSION_MAX_LIFETIME_SECONDS,
    )
    if (
      !Number.isSafeInteger(now.getTime()) ||
      !Number.isSafeInteger(sessionTtlMilliseconds) ||
      sessionMaxLifetimeMilliseconds instanceof Error
    ) {
      throw new SystemSessionUnavailableError()
    }

    const systemContext = createContext({ env: { DB: database }, var: context.var }, () => now)
    const body = context.req.valid("json")
    const rateLimit = new LoginRateLimitAdapter(systemContext)
    const gate = await rateLimit.recordAndCheck({
      identifier: body.subject,
      ip: context.req.header("CF-Connecting-IP") ?? null,
      now: now.getTime(),
    })
    if (gate.limited) {
      throw new SystemAuthenticationRateLimitedError()
    }

    const systemPasswordCredentialAdapter = new SystemPasswordCredentialAdapter(systemContext)
    const authentication = await systemPasswordCredentialAdapter.authenticate(
      { subject: body.subject, password: body.password, now },
      {
        dummyHash: decoySystemPasswordHash,
        needsRehash: (passwordHash) => passwordHashNeedsRehash(passwordHash),
        verify: (password, passwordHash) => verifySystemPassword(password, passwordHash, pepper),
      },
    )
    if (authentication instanceof Error) {
      throw new SystemSessionUnavailableError()
    }
    // 追加の認証制約は、共通の試行制限とパスワード照合を通った Account にだけ適用する。
    const policy = context.var.systemPasswordSessionPolicy
    const permitted =
      authentication.kind === "authenticated" && policy !== undefined
        ? await policy.allows({ accountId: authentication.accountId })
        : true
    if (permitted instanceof Error) {
      throw new SystemSessionUnavailableError()
    }
    if (authentication.kind === "rejected" || !permitted) {
      // 未知subjectと誤passwordを同じreasonで監査し、監査不能ならfail closedにする。
      const systemPasswordLoginAuditAdapter = new SystemPasswordLoginAuditAdapter(systemContext)
      const audited = await systemPasswordLoginAuditAdapter.recordDenied("invalid_credentials", now)
      if (audited instanceof Error) {
        throw new SystemSessionUnavailableError()
      }
      throw new SystemCredentialsInvalidError()
    }

    await rateLimit.resetForIdentifier({ identifier: body.subject })

    // 二段階認証が有効な Account は、パスワードだけでは session を発行しない。
    const accountId = zAccountId.safeParse(authentication.accountId)
    if (!accountId.success) {
      throw new SystemSessionUnavailableError()
    }
    const systemTotpCredentialRepository = new SystemTotpCredentialRepository(systemContext)
    const verifySystemTotpFactor = new VerifySystemTotpFactor(systemContext, {
      systemTotpCredentialRepository,
      rateLimit,
    })
    const secondFactor = await verifySystemTotpFactor.execute({
      accountId: accountId.data,
      code: body.totp_code ?? null,
      keyMaterial: pepper,
    })
    if (secondFactor instanceof Error) {
      throw new SystemSessionUnavailableError()
    }
    if (secondFactor.kind === "rejected") {
      if (secondFactor.reason === "code_required") {
        throw new SystemTotpCodeRequiredError()
      }
      if (secondFactor.reason === "rate_limited") {
        throw new SystemAuthenticationRateLimitedError()
      }
      throw new SystemCredentialsInvalidError()
    }

    const metadataJson = StableSystemAuditJsonValue.create({
      client_ip: context.req.header("CF-Connecting-IP") ?? null,
      transport: "system.sessions.password",
      ...(secondFactor.kind === "verified" ? { second_factor: secondFactor.method } : {}),
    })
    if (metadataJson instanceof Error) {
      throw new SystemSessionUnavailableError()
    }
    const accountRepository = new SystemAccountRepository(systemContext)
    const sessionRepository = new SystemSessionRepository(systemContext)
    const materialService = new SystemSessionMaterialService()
    const accessTokenIssuer = new SystemAccessTokenIssuer(context.env.JWT_SECRET ?? "")
    const issueSystemSession = new IssueSystemSession(systemContext, {
      accountRepository,
      sessionRepository,
      materialService,
      accessTokenIssuer,
      sessionTtlMilliseconds,
      sessionMaxLifetimeMilliseconds,
    })
    const issuance = await issueSystemSession.execute({
      accountId: authentication.accountId,
      tokenVersion: authentication.tokenVersion,
      now,
      auditContext: { authorizationJson: null, metadataJson: metadataJson?.toString() ?? null },
    })
    if (issuance instanceof Error) {
      throw new SystemSessionUnavailableError()
    }
    if (issuance.kind === "rejected") {
      // 未知subjectと誤passwordを同じreasonで監査し、監査不能ならfail closedにする。
      const systemPasswordLoginAuditAdapter = new SystemPasswordLoginAuditAdapter(systemContext)
      const audited = await systemPasswordLoginAuditAdapter.recordDenied("invalid_credentials", now)
      if (audited instanceof Error) {
        throw new SystemSessionUnavailableError()
      }
      throw new SystemCredentialsInvalidError()
    }

    return context.json(
      {
        account_id: issuance.accountId,
        access_token: issuance.accessToken,
        refresh_token: issuance.rawToken,
        session_id: issuance.sessionId,
        expires_at: issuance.expiresAt.toISOString(),
      },
      201,
    )
  },
)

// @authorization public - refresh tokenのrotationと再利用検知をSystemが行う
export const PATCH = sessionFactory.createHandlers(
  zValidator(
    "json",
    z.object({
      refresh_token: z
        .string()
        .length(64)
        .regex(/^[0-9a-f]+$/i),
    }),
  ),
  async (context) => {
    const database = context.env?.DB
    if (database === undefined) {
      throw new SystemSessionUnavailableError()
    }

    const now = new Date(context.env.NOW ?? Date.now())
    const sessionTtlMilliseconds = Number(context.env.SYSTEM_SESSION_TTL_SECONDS ?? 604_800) * 1_000
    const sessionMaxLifetimeMilliseconds = readSystemSessionMaxLifetimeMilliseconds(
      context.env.SYSTEM_SESSION_MAX_LIFETIME_SECONDS,
    )
    if (
      !Number.isSafeInteger(now.getTime()) ||
      !Number.isSafeInteger(sessionTtlMilliseconds) ||
      sessionMaxLifetimeMilliseconds instanceof Error
    ) {
      throw new SystemSessionUnavailableError()
    }

    const systemContext = createContext({ env: { DB: database }, var: context.var }, () => now)
    const accountRepository = new SystemAccountRepository(systemContext)
    const sessionRepository = new SystemSessionRepository(systemContext)
    const systemAuditEventRepository = new SystemAuditEventRepository(systemContext)
    const materialService = new SystemSessionMaterialService()
    const accessTokenIssuer = new SystemAccessTokenIssuer(context.env.JWT_SECRET ?? "")
    const rotateSystemSession = new RotateSystemSession(systemContext, {
      accountRepository,
      sessionRepository,
      systemAuditEventRepository,
      materialService,
      accessTokenIssuer,
      sessionTtlMilliseconds,
      sessionMaxLifetimeMilliseconds,
    })
    const rotation = await rotateSystemSession.execute({
      rawToken: context.req.valid("json").refresh_token,
      now,
      auditContext: { authorizationJson: null, metadataJson: null },
    })
    if (rotation instanceof Error) {
      throw new SystemSessionUnavailableError()
    }
    if (rotation.kind === "rejected") {
      throw new SystemInvalidSessionError()
    }

    return context.json(
      {
        account_id: rotation.accountId,
        access_token: rotation.accessToken,
        refresh_token: rotation.rawToken,
        session_id: rotation.sessionId,
        expires_at: rotation.expiresAt.toISOString(),
      },
      200,
    )
  },
)

// @authorization public - tokenの実在を漏らさずSession familyを冪等失効する
export const DELETE = sessionFactory.createHandlers(
  zValidator(
    "json",
    z.object({
      refresh_token: z
        .string()
        .length(64)
        .regex(/^[0-9a-f]+$/i),
    }),
  ),
  async (context) => {
    const database = context.env?.DB
    if (database === undefined) {
      throw new SystemSessionUnavailableError()
    }

    const now = new Date(context.env.NOW ?? Date.now())
    const sessionTtlMilliseconds = Number(context.env.SYSTEM_SESSION_TTL_SECONDS ?? 604_800) * 1_000
    if (!Number.isSafeInteger(now.getTime()) || !Number.isSafeInteger(sessionTtlMilliseconds)) {
      throw new SystemSessionUnavailableError()
    }

    const systemContext = createContext({ env: { DB: database }, var: context.var }, () => now)
    const sessionRepository = new SystemSessionRepository(systemContext)
    const materialService = new SystemSessionMaterialService()
    const revokeSystemSession = new RevokeSystemSession(systemContext, {
      sessionRepository,
      materialService,
    })
    const revocation = await revokeSystemSession.execute({
      rawToken: context.req.valid("json").refresh_token,
      now,
      auditContext: { authorizationJson: null, metadataJson: null },
    })
    if (revocation instanceof Error) {
      throw new SystemSessionUnavailableError()
    }

    return context.body(null, 204)
  },
)
