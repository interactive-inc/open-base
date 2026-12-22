import type { Context } from "@open-base/core/lib/database/execution-context"
import type { OpenIdentityLoginAudit } from "@open-base/core/system/audit/interface/operations/open-identity-login-audit"
import type { RecordSystemIdentityLoginTokenAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/record-system-identity-login-token.adapter"
import type { SystemIdentityLoginAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-identity-login.adapter"
import type { SystemIdentityVerificationKeyAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-identity-verification-key.adapter"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import type { OpenIssueSystemSession } from "@open-base/core/system/identity/interface/operations/open-issue-system-session"
import type { SystemIdentityTokenVerifier } from "@open-base/core/system/identity/lib/auth/system-identity-token-verifier"

type Deps = Readonly<{
  verificationKeyAdapter: SystemIdentityVerificationKeyAdapter
  tokenVerifier: SystemIdentityTokenVerifier
  loginTokenAdapter: RecordSystemIdentityLoginTokenAdapter
  identityLoginAdapter: SystemIdentityLoginAdapter
  sessionIssuer: OpenIssueSystemSession
  loginAudit: OpenIdentityLoginAudit
}>

type SystemIdentitySessionIssuance =
  | Readonly<{
      kind: "issued"
      accountId: string
      accessToken: string
      refreshToken: string
      sessionId: string
      expiresAt: Date
    }>
  | Readonly<{
      kind: "rejected"
      reason:
        | "invalid_token"
        | "email_unverified"
        | "token_replayed"
        | "account_not_found"
        | "account_inactive"
    }>
  | Readonly<{ kind: "unavailable" }>

type Props = Readonly<{
  token: string
  /** 配備の設定。発行者の公開鍵を直接渡さなければ、発行者から取得する。 */
  identityJwks: string | undefined
  identityIssuer: string
  identityAudience: string
  sessionTtlMilliseconds: number
  sessionMaxLifetimeMilliseconds: number
  now: Date
}>

/** 外部IDでシステムセッションを発行する。 */
export class IssueSystemIdentitySession {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<SystemIdentitySessionIssuance> {
    if (
      !Number.isSafeInteger(props.now.getTime()) ||
      props.identityIssuer.length === 0 ||
      props.identityAudience.length === 0
    ) {
      return { kind: "unavailable" }
    }

    const verificationKey = this.deps.verificationKeyAdapter.resolve({
      jwks: props.identityJwks,
      issuer: props.identityIssuer,
    })

    if (verificationKey instanceof Error) {
      return { kind: "unavailable" }
    }

    const claims = await this.deps.tokenVerifier.verify({
      token: props.token,
      verificationKey,
      issuer: props.identityIssuer,
      audience: props.identityAudience,
      now: props.now,
    })

    if ("reason" in claims) {
      return await this.reject("invalid_token", props.now)
    }

    if (claims.email_verified !== true) {
      return await this.reject("email_unverified", props.now)
    }

    const replay = await this.deps.loginTokenAdapter.recordSystemIdentityLoginToken({
      jti: claims.jti,
      expiresAt: new Date(claims.exp * 1_000),
      usedAt: props.now,
    })

    if (replay instanceof Error) {
      return { kind: "unavailable" }
    }

    if (replay === "replayed") {
      return await this.reject("token_replayed", props.now)
    }

    const login = await this.deps.identityLoginAdapter.find("oidc", claims.sub)

    if (login instanceof Error) {
      return { kind: "unavailable" }
    }

    if (login === null) {
      return await this.reject("account_not_found", props.now)
    }

    if (login.account.status !== "active") {
      return await this.reject("account_inactive", props.now)
    }

    const metadataJson = StableSystemAuditJsonValue.create({
      transport: "system.identity-sessions",
    })

    if (metadataJson instanceof Error) {
      return { kind: "unavailable" }
    }

    const issuance = await this.deps.sessionIssuer.execute({
      accountId: login.account.id,
      tokenVersion: login.account.tokenVersion,
      now: props.now,
      sessionTtlMilliseconds: props.sessionTtlMilliseconds,
      sessionMaxLifetimeMilliseconds: props.sessionMaxLifetimeMilliseconds,
      auditContext: { authorizationJson: null, metadataJson: metadataJson?.toString() ?? null },
    })

    if (issuance instanceof Error) {
      return { kind: "unavailable" }
    }

    if (issuance.kind === "rejected") {
      return await this.reject("account_inactive", props.now)
    }

    return Object.freeze({
      kind: "issued",
      accountId: issuance.accountId,
      accessToken: issuance.accessToken,
      refreshToken: issuance.rawToken,
      sessionId: issuance.sessionId,
      expiresAt: issuance.expiresAt,
    })
  }

  private async reject(
    reason: Extract<SystemIdentitySessionIssuance, { kind: "rejected" }>["reason"],
    now: Date,
  ): Promise<SystemIdentitySessionIssuance> {
    const audit = await this.deps.loginAudit.recordDenied(reason, now)

    return audit instanceof Error ? { kind: "unavailable" } : { kind: "rejected", reason }
  }
}
