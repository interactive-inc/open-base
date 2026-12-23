import { jwtVerify } from "jose"
import { z } from "zod"
import type { OidcConfiguration } from "./oidc-configuration.ts"
import type { OidcProviderMetadata } from "./oidc-provider-metadata.ts"

type OidcIdTokenClaims = Readonly<{
  subject: string
  /** 利用者がIdPで認証した時刻。無ければ null。 */
  authenticatedAt: Date | null
}>

const claimsSchema = z.object({
  sub: z.string().min(1).max(255),
  nonce: z.string(),
  aud: z.union([z.string(), z.array(z.string())]),
  azp: z.string().optional(),
  auth_time: z.number().int().nonnegative().optional(),
  iat: z.number().int().nonnegative(),
})

/**
 * ID tokenの署名、発行者、宛先、期限、nonceを検証する。
 * 宛先が複数あるときは、azpがこのclientであることも求める。
 */
export async function verifyOidcIdToken(
  input: Readonly<{
    token: string
    configuration: OidcConfiguration
    provider: Pick<OidcProviderMetadata, "issuer" | "algorithms" | "keys">
    nonce: string
    now: Date
  }>,
): Promise<OidcIdTokenClaims | null> {
  try {
    const verified = await jwtVerify(input.token, input.provider.keys, {
      algorithms: [...input.provider.algorithms],
      issuer: input.provider.issuer,
      audience: input.configuration.clientId,
      currentDate: input.now,
      requiredClaims: ["exp", "iat", "sub", "nonce"],
    })
    const claims = claimsSchema.safeParse(verified.payload)
    if (!claims.success || claims.data.nonce !== input.nonce) {
      return null
    }
    const audiences = typeof claims.data.aud === "string" ? [claims.data.aud] : claims.data.aud
    if (audiences.some((audience) => input.configuration.excludedAudiences.includes(audience))) {
      return null
    }
    if (audiences.length > 1 && claims.data.azp !== input.configuration.clientId) {
      return null
    }
    if (claims.data.azp !== undefined && claims.data.azp !== input.configuration.clientId) {
      return null
    }
    const authTime = claims.data.auth_time
    const nowSeconds = Math.floor(input.now.getTime() / 1_000)
    if (
      claims.data.iat > nowSeconds ||
      (authTime !== undefined && (authTime > nowSeconds || authTime > claims.data.iat))
    ) {
      return null
    }
    return Object.freeze({
      subject: claims.data.sub,
      authenticatedAt: authTime === undefined ? null : new Date(authTime * 1_000),
    })
  } catch {
    return null
  }
}
