import { rayId } from "@/lib/ray-id"
import { measure } from "@/lib/telemetry"
import { Hono, type ExecutionContext } from "hono"
import { bodyLimit } from "hono/body-limit"
import { decodeJwt } from "jose"
import { UnavailableError } from "@open-base/core/lib/errors"
import { reportApiError } from "@/api/error-response/report-api-error"
import { createRuntimeApp } from "@/api/runtime-app"
import { readSignInMethod } from "@/api/http/auth/read-sign-in-method"
import { checkAccess } from "./check-access"
import { type Environment } from "./environment"
import { isLocal } from "./is-local"
import { authentication } from "./authentication"
import { withSession } from "./session"
import { remote } from "./remote"
import { humanPage } from "./human"
import { isAnonymousApiPath } from "@/api/http/auth/anonymous-routes"
import { withoutCredentials } from "@/api/http/auth/without-credentials"

const api = createRuntimeApp()
async function dispatch(request: Request, env: Environment, execution?: ExecutionContext) {
  const url = new URL(request.url)
  if (!url.pathname.startsWith("/api/") || url.pathname.startsWith("/api//")) {
    return new Response(null, { status: 404 })
  }
  url.pathname = url.pathname.slice(4)
  return api.fetch(new Request(url.href, request), env, execution)
}
export const gateway = new Hono<{ Bindings: Environment }>()
gateway.onError((error, c) => {
  reportApiError(error, c, { kind: "unhandled", status: 503, requestId: undefined })
  return new Response(null, { status: 503 })
})
gateway.use("*", async (c, next) => {
  const request = c.req.raw
  const url = new URL(request.url)
  const path = url.pathname
  const profile = c.env.CONNECTION_PROFILE ?? "access"
  const connector = path === "/connector" && (profile === "both" || profile === "connector")
  const deny = (status: number) => {
    measure(
      c.env.OPERATION_METRICS,
      "ingress",
      "gateway",
      connector ? "connector" : "access",
      "denied",
      0,
      status,
    )
    console.warn(
      JSON.stringify({
        event: "ingress_denied",
        entry: connector ? "connector" : "access",
        status,
        ray_id: rayId(request.headers.get("cf-ray") ?? undefined),
      }),
    )
    return new Response(null, { status })
  }
  if (url.origin !== c.env.API_ORIGIN) {
    return deny(403)
  }
  if (!isLocal(c.env) && url.protocol !== "https:") {
    return deny(403)
  }
  if (!connector) {
    const access = await checkAccess(request, c.env)
    if (access !== 200) {
      return deny(access)
    }
    if (path === "/connector" || (profile !== "access" && profile !== "both")) {
      return deny(404)
    }
    // 専用宛先を含む複数audの資格も通常経路では拒否する。
    const bearer = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1]
    if (bearer?.split(".").length === 3) {
      try {
        const { aud } = decodeJwt(bearer)
        if ([aud].flat().includes(url.origin + "/connector")) {
          return deny(401)
        }
      } catch {
        return deny(401)
      }
    }
  }
  if (path === "/mcp" || connector) {
    const origin = request.headers.get("origin")
    if (origin !== null && origin !== url.origin) {
      return deny(403)
    }
    if (!isLocal(c.env) && !c.env.API_RATE_LIMITER) {
      return deny(503)
    }
    if (
      c.env.API_RATE_LIMITER &&
      !(
        await c.env.API_RATE_LIMITER.limit({
          key: request.headers.get("cf-connecting-ip") ?? "unknown-ip",
        })
      ).success
    ) {
      return deny(429)
    }
  }
  await next()
  if (c.res.status === 401 || c.res.status === 403) {
    console.warn(
      JSON.stringify({
        event: "authorization_denied",
        entry: connector ? "connector" : "access",
        status: c.res.status,
        ray_id: rayId(request.headers.get("cf-ray") ?? undefined),
      }),
    )
  }
  // 添付の本体のように、もっと厳しい指定を付けた応答は、そのまま返す。
  if (!c.res.headers.get("Cache-Control")?.includes("no-store")) {
    c.header("Cache-Control", "no-store")
  }
})
gateway.on(["GET", "POST"], "/api/auth/*", async (c) => {
  const response = await authentication(c.req.raw, c.env).handler(c.req.raw)
  // 認証の部品は例外を自分で応答に変え、原因を実行ログへ出す。ここでは失敗した事実を記録する。
  if (response.status >= 500) {
    reportApiError(new UnavailableError("authentication_failed"), c, {
      kind: "unhandled",
      status: response.status,
      requestId: undefined,
    })
  }
  return response
})
gateway.all("/api/*", async (c) => {
  // 通報と相談の受け付けと確認は、送った人を特定しないためにセッションを読まず、資格情報を業務へ渡さない。
  if (isAnonymousApiPath(new URL(c.req.url).pathname.slice(4))) {
    return dispatch(withoutCredentials(c.req.raw), c.env, c.executionCtx)
  }
  return dispatch(c.req.raw, await withSession(c.req.raw, c.env, false), c.executionCtx)
})

for (const path of ["/mcp", "/connector"]) {
  gateway.all(path, bodyLimit({ maxSize: 1_000_000 }), (c) => {
    return remote(
      c.req.raw,
      c.env,
      path === "/connector",
      (request, env) => dispatch(request, env, c.executionCtx),
      c.env.OPERATION_LOGS === "1" && "tracing" in c.executionCtx
        ? (c.executionCtx.tracing as Tracing)
        : undefined,
    )
  })
}
gateway.get("/", (c) => c.json({ service: "open-base" }))
for (const path of [
  "/sign-in",
  "/device",
  "/enroll",
  "/decisions/applications/:id",
  "/decisions/reviews/:id",
  "/decisions/tasks/:id",
]) {
  gateway.get(path, (c) => humanPage(readSignInMethod(c.env)))
}
