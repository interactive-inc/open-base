import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SystemSignedInSessionChannel } from "@open-base/core/system/identity/interface/request-environment/system-signed-in-session-channel"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { SystemStepUpGrantEntity } from "@open-base/core/system/identity/domain/entities/system-step-up-grant.entity"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { LoginRateLimitAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/login-rate-limit.adapter"
import { SystemPasswordCredentialAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-password-credential.adapter"
import { RecordSystemIdentityLoginTokenAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/record-system-identity-login-token.adapter"
import { SystemIdentityLoginAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-identity-login.adapter"
import { SystemIdentityVerificationKeyAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-identity-verification-key.adapter"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemStepUpGrantRepository } from "@open-base/core/system/identity/infrastructure/repositories/iam/system-step-up-grant.repository"
import { decoySystemPasswordHash } from "@open-base/core/system/identity/lib/auth/decoy-system-password-hash"
import { passwordHashNeedsRehash } from "@open-base/core/system/identity/lib/auth/password-hash-needs-rehash"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"
import { SystemIdentityTokenVerifier } from "@open-base/core/system/identity/lib/auth/system-identity-token-verifier"
import { verifySystemPassword } from "@open-base/core/system/identity/lib/auth/verify-system-password"
import {
  SystemAuthenticationRateLimitedError,
  SystemCredentialsInvalidError,
  SystemPrincipalUnavailableError,
} from "@/lib/system/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const STEP_UP_LIFETIME_MILLISECONDS = 5 * 60 * 1_000
const EXTERNAL_IDENTITY_FRESHNESS_MILLISECONDS = 5 * 60 * 1_000

const requestBody = z.union([
  z.object({ method: z.literal("session") }).strict(),
  z.object({ password: z.string().min(1).max(200) }).strict(),
  z.object({ method: z.literal("password"), password: z.string().min(1).max(200) }).strict(),
  z
    .object({ method: z.literal("external_identity"), token: z.string().min(1).max(4_096) })
    .strict(),
])

// @authorization authenticated - 現在のHuman Accountの資格情報か直前の本人確認を検証して短命grantを発行する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("json", requestBody),
  async (context) => {
    const now = context.var.now()
    const pepper = context.env.PEPPER_SECRET
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemPrincipalUnavailableError()
    }
    const accountId = zAccountId.safeParse(context.var.userId)
    if (!accountId.success) {
      throw new SystemPrincipalUnavailableError(accountId.error)
    }
    const body = context.req.valid("json")
    let method: "password" | "passkey" | "external_identity" = "password"
    if ("method" in body && body.method === "session") {
      const session = new SystemSignedInSessionChannel({ env: context.env }).read()
      const at = session?.authenticatedAt?.getTime() ?? Number.NaN
      if (
        session === null ||
        session.method === "device" ||
        session.accountId !== accountId.data ||
        !Number.isSafeInteger(at) ||
        at > now.getTime() ||
        now.getTime() - at > EXTERNAL_IDENTITY_FRESHNESS_MILLISECONDS
      ) {
        throw new SystemCredentialsInvalidError()
      }
      method = session.method === "oidc" ? "external_identity" : session.method
    }
    if (!("method" in body) || body.method === "password") {
      if (pepper === undefined || pepper.length === 0) {
        throw new SystemPrincipalUnavailableError()
      }
      // 盗まれたセッションから現在のパスワードを総当たりされないよう、検証より前にAccount単位で数える。
      const rateLimit = new LoginRateLimitAdapter(context)
      const gate = await rateLimit.recordAndCheckPasswordReauthentication({
        accountId: accountId.data,
        now: now.getTime(),
      })
      if (gate.limited) {
        throw new SystemAuthenticationRateLimitedError()
      }
      const systemPasswordCredentialAdapter = new SystemPasswordCredentialAdapter(context)
      const authentication = await systemPasswordCredentialAdapter.authenticateAccount(
        { accountId: accountId.data, password: body.password, now },
        {
          dummyHash: decoySystemPasswordHash,
          needsRehash: (passwordHash) => passwordHashNeedsRehash(passwordHash),
          verify: (password, passwordHash) => verifySystemPassword(password, passwordHash, pepper),
        },
      )
      if (authentication instanceof Error) {
        throw new SystemPrincipalUnavailableError(authentication)
      }
      if (authentication.kind === "rejected") {
        throw new SystemCredentialsInvalidError()
      }
      await rateLimit.resetPasswordReauthentication({ accountId: accountId.data })
    } else if (body.method === "external_identity") {
      method = "external_identity"
      const issuer = context.env.IDENTITY_ISSUER
      const audience = context.env.IDENTITY_AUDIENCE
      if (issuer === undefined || audience === undefined) {
        throw new SystemPrincipalUnavailableError()
      }
      const systemIdentityVerificationKeyAdapter = new SystemIdentityVerificationKeyAdapter(context)
      const verificationKey = systemIdentityVerificationKeyAdapter.resolve({
        jwks: context.env.IDENTITY_JWKS,
        issuer,
      })
      if (verificationKey instanceof Error) {
        throw new SystemPrincipalUnavailableError(verificationKey)
      }
      const systemIdentityTokenVerifier = new SystemIdentityTokenVerifier({
        excludedAudience: context.env.SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE,
      })
      const claims = await systemIdentityTokenVerifier.verify({
        token: body.token,
        verificationKey,
        issuer,
        audience,
        now,
      })
      // token の発行時刻は更新でも新しくなるので、利用者が認証した時刻で新しさを判定する。
      // 認証時刻を載せない IdP の token は、再認証の証拠にならないので拒否する。
      const authenticatedAt =
        "reason" in claims || claims.auth_time === undefined ? Number.NaN : claims.auth_time * 1_000
      if (
        "reason" in claims ||
        !claims.email_verified ||
        !Number.isSafeInteger(authenticatedAt) ||
        authenticatedAt > now.getTime() ||
        now.getTime() - authenticatedAt > EXTERNAL_IDENTITY_FRESHNESS_MILLISECONDS
      ) {
        throw new SystemCredentialsInvalidError()
      }
      const systemIdentityLoginAdapter = new SystemIdentityLoginAdapter(context)
      const login = await systemIdentityLoginAdapter.find("oidc", claims.sub)
      if (login instanceof Error) {
        throw new SystemPrincipalUnavailableError(login)
      }
      if (
        login === null ||
        login.account.id !== accountId.data ||
        login.account.status !== "active"
      ) {
        throw new SystemCredentialsInvalidError()
      }
      const recordSystemIdentityLoginTokenAdapter = new RecordSystemIdentityLoginTokenAdapter(
        context,
      )
      const replay = await recordSystemIdentityLoginTokenAdapter.recordSystemIdentityLoginToken({
        jti: claims.jti,
        expiresAt: new Date(claims.exp * 1_000),
        usedAt: now,
      })
      if (replay instanceof Error) {
        throw new SystemPrincipalUnavailableError(replay)
      }
      if (replay === "replayed") {
        throw new SystemCredentialsInvalidError()
      }
    }

    const material = new SystemPrincipalSecretService()
    const rawToken = material.generateRawSecret()
    if (rawToken instanceof Error) {
      throw new SystemPrincipalUnavailableError(rawToken)
    }
    const tokenHash = await material.hashRawSecret(rawToken)
    if (tokenHash instanceof Error) {
      throw new SystemPrincipalUnavailableError(tokenHash)
    }
    const expiresAt = new Date(now.getTime() + STEP_UP_LIFETIME_MILLISECONDS)
    const metadata = StableSystemAuditJsonValue.create({
      expires_at: expiresAt.toISOString(),
      method,
    })
    if (metadata === null || metadata instanceof Error) {
      throw new SystemPrincipalUnavailableError(metadata)
    }
    const event = createAuditEvent(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: SYSTEM_AUDIT_ACTIONS.authStepUpIssued,
      targetType: "system:account",
      targetId: context.var.userId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: metadata.toString(),
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemPrincipalUnavailableError(event)
    }
    const grant = SystemStepUpGrantEntity.create({
      id: crypto.randomUUID(),
      accountId: accountId.data,
      tokenHash,
      method,
      issuedAt: now,
      expiresAt,
    })
    if (grant instanceof Error) {
      throw new SystemPrincipalUnavailableError(grant)
    }
    const systemStepUpGrantRepository = new SystemStepUpGrantRepository(context)
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(event)
    const result = await systemStepUpGrantRepository.create(grant, auditStatements)
    if (result instanceof Error) {
      throw new SystemPrincipalUnavailableError(result)
    }

    return context.json(
      { step_up_token: rawToken, method, expires_at: expiresAt.toISOString() },
      201,
    )
  },
)
