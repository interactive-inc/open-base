/** /system/cli-authorization-callback */
import {
  SystemCLIAuthorizationInvalidError,
  SystemCLILoginUnavailableError,
} from "@/lib/system/errors"
import { SystemCliIdentityRedirectUriValue } from "@open-base/core/system/identity/domain/values/oauth/system-cli-identity-redirect-uri.value"
import { SystemCliLoginAuditAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-cli-login-audit.adapter"
import { ConsumeSystemCliLoginStateAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/consume-system-cli-login-state.adapter"
import { CreateSystemCliLoginCodeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/create-system-cli-login-code.adapter"
import { ExchangeSystemIdentityCodeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/exchange-system-identity-code.adapter"
import { RecordSystemIdentityLoginTokenAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/record-system-identity-login-token.adapter"
import { SystemIdentityLoginAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-identity-login.adapter"
import { SystemIdentityTokenVerifier } from "@open-base/core/system/identity/lib/auth/system-identity-token-verifier"
import { SystemIdentityVerificationKeyAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-identity-verification-key.adapter"
import { systemLoginCodeHash } from "@open-base/core/system/identity/lib/auth/system-login-code-hash"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization public - 外部Identity providerからCLI authorizationを完了する
export const GET = systemFactory.createHandlers(
  zValidator(
    "query",
    z.object({
      code: z.string().min(1).max(512).optional(),
      state: z.string().min(1).max(512).optional(),
      error: z.string().min(1).max(200).optional(),
    }),
  ),
  async (context) => {
    const now = context.var.now()
    const query = context.req.valid("query")
    if (query.state === undefined) {
      throw new SystemCLIAuthorizationInvalidError()
    }

    const consumed = await new ConsumeSystemCliLoginStateAdapter(
      context,
    ).consumeSystemCliLoginState(query.state, now)
    if (consumed instanceof Error) {
      throw new SystemCLILoginUnavailableError()
    }
    if (consumed === null) {
      throw new SystemCLIAuthorizationInvalidError()
    }

    const loopbackUrl = new URL(`http://127.0.0.1:${consumed.port}/callback`)
    loopbackUrl.searchParams.set("state", consumed.cliState)
    if (query.error !== undefined || query.code === undefined) {
      const reason = query.error === undefined ? "missing_code" : "identity_provider_denied"
      const audited = await new SystemCliLoginAuditAdapter(context).recordDenied(reason, now)
      loopbackUrl.searchParams.set(
        "error",
        audited instanceof Error ? "audit_unavailable" : "identity_login_denied",
      )
      return context.redirect(loopbackUrl.toString(), 302)
    }

    const issuer = context.env.IDENTITY_ISSUER
    const apiOrigin = context.env.API_ORIGIN
    const redirectUri =
      apiOrigin === undefined
        ? new Error("API origin is not configured")
        : SystemCliIdentityRedirectUriValue.create(apiOrigin)
    const verificationKey =
      issuer === undefined || issuer.length === 0
        ? new Error("identity issuer is not configured")
        : new SystemIdentityVerificationKeyAdapter({
            jwks: context.env.IDENTITY_JWKS,
            issuer,
          }).resolve()
    if (
      issuer === undefined ||
      issuer.length === 0 ||
      redirectUri instanceof Error ||
      verificationKey instanceof Error
    ) {
      loopbackUrl.searchParams.set("error", "cli_login_unavailable")
      return context.redirect(loopbackUrl.toString(), 302)
    }

    const token = await new ExchangeSystemIdentityCodeAdapter().exchangeSystemIdentityCode({
      code: query.code,
      codeVerifier: consumed.codeVerifier,
      redirectUri: redirectUri.toString(),
      issuer,
    })
    if (token instanceof Error) {
      const audited = await new SystemCliLoginAuditAdapter(context).recordDenied(
        "invalid_token",
        now,
      )
      loopbackUrl.searchParams.set(
        "error",
        audited instanceof Error ? "audit_unavailable" : "identity_login_denied",
      )
      return context.redirect(loopbackUrl.toString(), 302)
    }

    const claims = await new SystemIdentityTokenVerifier({
      excludedAudience: context.env.SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE,
    }).verify({
      token,
      verificationKey,
      issuer,
      audience: new URL(redirectUri.toString()).origin,
      now,
    })
    if ("reason" in claims || claims.email_verified !== true) {
      const reason = "reason" in claims ? "invalid_token" : "email_unverified"
      const audited = await new SystemCliLoginAuditAdapter(context).recordDenied(reason, now)
      loopbackUrl.searchParams.set(
        "error",
        audited instanceof Error ? "audit_unavailable" : "identity_login_denied",
      )
      return context.redirect(loopbackUrl.toString(), 302)
    }

    const marked = await new RecordSystemIdentityLoginTokenAdapter(
      context,
    ).recordSystemIdentityLoginToken({
      jti: claims.jti,
      expiresAt: new Date(claims.exp * 1_000),
      usedAt: now,
    })
    if (marked instanceof Error) {
      loopbackUrl.searchParams.set("error", "cli_login_unavailable")
      return context.redirect(loopbackUrl.toString(), 302)
    }
    if (marked === "replayed") {
      const audited = await new SystemCliLoginAuditAdapter(context).recordDenied(
        "token_replayed",
        now,
      )
      loopbackUrl.searchParams.set(
        "error",
        audited instanceof Error ? "audit_unavailable" : "identity_login_denied",
      )
      return context.redirect(loopbackUrl.toString(), 302)
    }

    const login = await new SystemIdentityLoginAdapter(context).find("oidc", claims.sub)
    if (login instanceof Error) {
      loopbackUrl.searchParams.set("error", "cli_login_unavailable")
      return context.redirect(loopbackUrl.toString(), 302)
    }
    if (login === null || login.account.status !== "active") {
      const reason = login === null ? "account_not_found" : "account_inactive"
      const audited = await new SystemCliLoginAuditAdapter(context).recordDenied(reason, now)
      loopbackUrl.searchParams.set(
        "error",
        audited instanceof Error ? "audit_unavailable" : "identity_login_denied",
      )
      return context.redirect(loopbackUrl.toString(), 302)
    }

    const rawCode = crypto.randomUUID()
    const codeHash = await systemLoginCodeHash(rawCode)
    if (codeHash instanceof Error) {
      loopbackUrl.searchParams.set("error", "cli_login_unavailable")
      return context.redirect(loopbackUrl.toString(), 302)
    }
    const codeCreated = await new CreateSystemCliLoginCodeAdapter(context).createSystemCliLoginCode(
      {
        codeHash,
        accountId: login.account.id,
        tokenVersion: login.account.tokenVersion,
        createdAt: now,
        expiresAt: new Date(now.getTime() + 60_000),
      },
    )
    if (codeCreated instanceof Error) {
      loopbackUrl.searchParams.set("error", "cli_login_unavailable")
      return context.redirect(loopbackUrl.toString(), 302)
    }

    loopbackUrl.searchParams.set("code", rawCode)
    return context.redirect(loopbackUrl.toString(), 302)
  },
)
