/** /system/cli-authorizations */
import { SystemCLILoginUnavailableError } from "@/lib/system/errors"
import { SystemIdentityIssuerValue } from "@open-base/core/system/identity/domain/values/identity/system-identity-issuer.value"
import { SystemCliIdentityRedirectUriValue } from "@open-base/core/system/identity/domain/values/oauth/system-cli-identity-redirect-uri.value"
import { CreateSystemCliLoginStateAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/create-system-cli-login-state.adapter"
import { createSystemPkce } from "@open-base/core/system/identity/lib/auth/create-system-pkce"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization public - CLIが外部Identity providerで本人確認を始める
export const GET = systemFactory.createHandlers(
  zValidator(
    "query",
    z.object({
      port: z.coerce.number().int().min(1).max(65_535),
      state: z.string().min(1).max(512),
    }),
  ),
  async (context) => {
    const identityLoginUrl = context.env.IDENTITY_LOGIN_URL
    const apiOrigin = context.env.API_ORIGIN
    if (
      identityLoginUrl === undefined ||
      identityLoginUrl.length === 0 ||
      apiOrigin === undefined ||
      apiOrigin.length === 0
    ) {
      throw new SystemCLILoginUnavailableError()
    }

    if (!URL.canParse(identityLoginUrl)) {
      throw new SystemCLILoginUnavailableError()
    }
    const brokerUrl = new URL(identityLoginUrl)
    const redirectUri = SystemCliIdentityRedirectUriValue.create(apiOrigin)
    if (
      !new SystemIdentityIssuerValue({ issuer: brokerUrl }).isSecure ||
      brokerUrl.username !== "" ||
      brokerUrl.password !== "" ||
      brokerUrl.hash !== "" ||
      redirectUri instanceof Error
    ) {
      throw new SystemCLILoginUnavailableError()
    }

    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemCLILoginUnavailableError()
    }
    const pkce = await createSystemPkce()
    const brokerState = crypto.randomUUID()
    const query = context.req.valid("query")
    const createSystemCliLoginStateAdapter = new CreateSystemCliLoginStateAdapter(context)
    const created = await createSystemCliLoginStateAdapter.createSystemCliLoginState({
      state: brokerState,
      port: query.port,
      cliState: query.state,
      codeVerifier: pkce.verifier,
      createdAt: now,
      expiresAt: new Date(now.getTime() + 600_000),
    })
    if (created instanceof Error) {
      throw new SystemCLILoginUnavailableError()
    }

    brokerUrl.searchParams.set("callback", redirectUri.toString())
    brokerUrl.searchParams.set("state", brokerState)
    brokerUrl.searchParams.set("code_challenge", pkce.challenge)
    brokerUrl.searchParams.set("code_challenge_method", "S256")

    return context.redirect(brokerUrl.toString(), 302)
  },
)
