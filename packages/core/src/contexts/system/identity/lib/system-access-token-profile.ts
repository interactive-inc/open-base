import type { AccessTokenProfile } from "@open-base/core/system/identity/lib/access-token-service"

const SYSTEM_ACCESS_TOKEN_ISSUER = "urn:system:account"
const SYSTEM_ACCESS_TOKEN_AUDIENCE = "urn:system:api"
const SYSTEM_ACCESS_TOKEN_MAX_AGE_SECONDS = 60 * 60

export const SYSTEM_ACCESS_TOKEN_PROFILE = Object.freeze({
  issuer: SYSTEM_ACCESS_TOKEN_ISSUER,
  audience: SYSTEM_ACCESS_TOKEN_AUDIENCE,
  purpose: "api-session",
  maxAgeSeconds: SYSTEM_ACCESS_TOKEN_MAX_AGE_SECONDS,
}) satisfies AccessTokenProfile
