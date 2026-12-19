import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose"
import type { Bindings } from "@/bindings"

export type Environment = Bindings & {
  ACCESS_MODE?: string
  ACCESS_ISSUER?: string
  ACCESS_AUDIENCE?: string
  CONNECTOR_METADATA_URL?: string
  CONNECTION_PROFILE?: string
  BETTER_AUTH_SECRET?: string
}
let cache: { issuer: string; keys: JWTVerifyGetKey } | undefined

function keysFor(issuer: string) {
  if (cache?.issuer !== issuer) {
    cache = {
      issuer,
      keys: createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer), { timeoutDuration: 4000 }),
    }
  }
  return cache.keys
}

export function isLocal(env: Environment) {
  return (
    env.ACCESS_MODE === "local" &&
    ["https://base.localhost", "http://127.0.0.1:18787", "http://localhost:18787"].includes(
      env.API_ORIGIN ?? "",
    )
  )
}

export async function checkAccess(request: Request, env: Environment, getKeys = keysFor) {
  const origin = new URL(request.url).origin
  if (origin !== env.API_ORIGIN) return 403
  if (isLocal(env)) return 200
  const issuer = env.ACCESS_ISSUER
  const audience = env.ACCESS_AUDIENCE
  if (!issuer || !audience?.trim() || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer))
    return 503
  const jwt = request.headers.get("cf-access-jwt-assertion")
  if (!jwt) return 401
  try {
    const { payload } = await jwtVerify(jwt, getKeys(issuer), {
      issuer,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat", "type"],
    })
    if (
      payload.type !== "app" ||
      typeof payload.iat !== "number" ||
      payload.iat > Date.now() / 1000 ||
      payload.iat >= Number(payload.exp)
    )
      return 401
    const subject = payload.sub || payload.common_name
    return typeof subject === "string" && subject.trim() !== "" ? 200 : 401
  } catch {
    return 401
  }
}
