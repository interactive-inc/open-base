import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { drizzle } from "drizzle-orm/d1"
import { schema } from "@/db/auth-schema"
import authOptions from "@/auth"
import { readSignedInSession } from "@/api/http/auth/read-signed-in-session"
import { readSignInMethod } from "@/api/http/auth/sign-in-method"
import { SystemSignedInSessionChannel } from "@open-base/core/system/identity/interface/request-environment/system-signed-in-session-channel"
import type { Environment } from "./access"

export function authentication(request: Request, env: Environment) {
  const origin = env.API_ORIGIN
  if (!origin || !env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32)
    throw new Error("Session configuration missing")
  return betterAuth(
    authOptions({
      env,
      request,
      dialect: "sqlite",
      defaults: {
        baseURL: origin,
        secret: env.BETTER_AUTH_SECRET,
        trustedOrigins: [origin],
        database: drizzleAdapter(drizzle(env.DB, { schema }), { provider: "sqlite", schema }),
      },
    }),
  )
}

export async function withSession(request: Request, env: Environment, remote: boolean) {
  const headers = new Headers()
  const authorization = request.headers.get("authorization")
  if (authorization) {
    if (!authorization.startsWith("Bearer ") || authorization.split(".").length === 3) return env
    headers.set("authorization", authorization)
  } else {
    const cookie = request.headers.get("cookie")
    if (remote || !cookie) return env
    headers.set("cookie", cookie)
  }
  const state = await authentication(request, env).api.getSession({ headers })
  const session = readSignedInSession(state, readSignInMethod(env))
  if (!session || ((remote || authorization) && session.method !== "device")) return env
  return new SystemSignedInSessionChannel({ env }).attach(session)
}
