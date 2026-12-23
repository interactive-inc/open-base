import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { drizzle } from "drizzle-orm/d1"
import { schema } from "@/db/auth-schema"
import authOptions from "@/auth"
import type { Environment } from "./environment"

export function authentication(request: Request, env: Environment) {
  const origin = env.API_ORIGIN
  if (!origin || !env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
    throw new Error("Session configuration missing")
  }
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
