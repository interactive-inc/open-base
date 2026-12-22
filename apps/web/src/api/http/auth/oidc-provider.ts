import { createRemoteJWKSet, type JWTVerifyGetKey } from "jose"
import { z } from "zod"
import { isSecureOidcUrl } from "./is-secure-oidc-url.ts"
import type { OidcConfiguration } from "./read-oidc-configuration.ts"

export type ProviderFetch = (url: string, init: RequestInit) => Promise<Response>

const ALLOWED_ALGORITHMS = ["EdDSA", "ES256", "ES384", "RS256", "PS256"] as const

const discoverySchema = z.object({
  issuer: z.string(),
  authorization_endpoint: z.string().url(),
  token_endpoint: z.string().url(),
  jwks_uri: z.string().url(),
  id_token_signing_alg_values_supported: z.array(z.string()).optional(),
  prompt_values_supported: z.array(z.string()).optional(),
})

export type OidcProviderMetadata = Readonly<{
  issuer: string
  authorizationEndpoint: string
  tokenEndpoint: string
  algorithms: ReadonlyArray<string>
  keys: JWTVerifyGetKey
  /** 発行者が `prompt=login`（認証し直しの強制）を受け付けると宣言しているか。 */
  supportsLoginPrompt: boolean
}>

/**
 * 発行者のdiscoveryを読む。issuerの一致と、endpointがHTTPSであることを確かめる。
 */
export async function discoverOidcProvider(
  configuration: OidcConfiguration,
  fetcher: ProviderFetch = fetch,
): Promise<OidcProviderMetadata | Error> {
  try {
    const url = `${configuration.issuer.replace(/\/$/, "")}/.well-known/openid-configuration`
    const response = await fetcher(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) {
      return new Error("OIDC discovery failed")
    }
    const parsed = discoverySchema.safeParse(await response.json())
    if (!parsed.success) {
      return new Error("OIDC discovery is invalid")
    }
    const metadata = parsed.data
    if (metadata.issuer !== configuration.issuer) {
      return new Error("OIDC issuer does not match")
    }
    const endpoints = [metadata.authorization_endpoint, metadata.token_endpoint, metadata.jwks_uri]
    if (endpoints.some((endpoint) => !isSecureOidcUrl(new URL(endpoint)))) {
      return new Error("OIDC endpoints must use HTTPS")
    }
    const supported = metadata.id_token_signing_alg_values_supported ?? ["RS256"]
    const algorithms = ALLOWED_ALGORITHMS.filter((algorithm) => supported.includes(algorithm))
    if (algorithms.length === 0) {
      return new Error("OIDC signing algorithm is not supported")
    }
    return Object.freeze({
      issuer: metadata.issuer,
      authorizationEndpoint: metadata.authorization_endpoint,
      tokenEndpoint: metadata.token_endpoint,
      algorithms,
      keys: createRemoteJWKSet(new URL(metadata.jwks_uri)),
      supportsLoginPrompt: metadata.prompt_values_supported?.includes("login") === true,
    })
  } catch (caught) {
    return caught instanceof Error ? caught : new Error("OIDC discovery failed")
  }
}
