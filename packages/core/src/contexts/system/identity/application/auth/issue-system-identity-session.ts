import type { JWTVerifyGetKey } from "jose"
import type { IdentityProvider } from "@open-base/core/system/identity/lib/authentication/identity-provider"
import type { IdentitySubject } from "@open-base/core/system/identity/lib/authentication/identity-subject"
import type { AccountEntity } from "@open-base/core/system/identity/domain/entities/account.entity"
import type { IdentityBindingEntity } from "@open-base/core/system/identity/domain/entities/identity-binding.entity"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemIdentityLoginAuditPort } from "@open-base/core/system/audit/interface/ports/system-identity-login-audit"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import type { SystemSessionIssuer } from "@open-base/core/system/identity/interface/ports/system-session-issuance"
import type { SystemIdentityTokenVerifier } from "@open-base/core/system/identity/lib/auth/system-identity-token-verifier"

type SystemIdentityLogin = Readonly<{
  account: AccountEntity
  identity: IdentityBindingEntity
}>

type Deps = Readonly<{
  identityIssuer: string
  identityAudience: string
  verificationKeyAdapter: Readonly<{ resolve: () => Error | JWTVerifyGetKey }>
  tokenVerifier: SystemIdentityTokenVerifier
  loginTokenAdapter: Readonly<{
    recordSystemIdentityLoginToken: (
      input: Readonly<{
        jti: string
        expiresAt: Date
        usedAt: Date
      }>,
    ) => Promise<"recorded" | "replayed" | Error>
  }>
  identityLoginAdapter: Readonly<{
    find: (
      provider: IdentityProvider,
      subject: IdentitySubject,
    ) => Promise<SystemIdentityLogin | null | Error>
  }>
  sessionIssuer: SystemSessionIssuer
  loginAuditAdapter: SystemIdentityLoginAuditPort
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

type Props = Readonly<{ token: string; now: Date }>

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
      this.deps.identityIssuer.length === 0 ||
      this.deps.identityAudience.length === 0
    ) {
      return { kind: "unavailable" }
    }

    const verificationKey = this.deps.verificationKeyAdapter.resolve()

    if (verificationKey instanceof Error) {
      return { kind: "unavailable" }
    }

    const claims = await this.deps.tokenVerifier.verify({
      token: props.token,
      verificationKey,
      issuer: this.deps.identityIssuer,
      audience: this.deps.identityAudience,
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
    const audit = await this.deps.loginAuditAdapter.recordDenied(reason, now)

    return audit instanceof Error ? { kind: "unavailable" } : { kind: "rejected", reason }
  }
}
