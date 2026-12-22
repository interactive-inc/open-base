import { logOperation } from "@/lib/http/operation-log"
import { factory } from "@/api/http/factory"
import { isAnonymousApiPath } from "@/api/http/auth/anonymous-routes"

const externalRequestIdPattern = /^[A-Za-z0-9._:/-]{1,128}$/

function toExternalRequestId(value: string | undefined): string | null {
  return value !== undefined && externalRequestIdPattern.test(value) ? value : null
}

export const requestContextMiddleware = factory.createMiddleware(async (c, next) => {
  // 通報と相談の受け付けと確認は、IPアドレスも外部の要求の識別子も読まず、要求の記録を残さない。
  if (isAnonymousApiPath(c.req.path)) {
    c.set("auditContext", {
      requestId: crypto.randomUUID(),
      clientName: "api",
      clientIp: null,
      externalRequestId: null,
    })
    await next()
    return
  }
  const clientHeader = c.req.header("X-Open-Base-Client")
  const clientName = clientHeader === "web" || clientHeader === "cli" ? clientHeader : "api"
  const requestId = crypto.randomUUID()
  const started = Date.now()

  c.set("auditContext", {
    requestId,
    clientName,
    clientIp: c.req.header("CF-Connecting-IP") ?? null,
    externalRequestId: toExternalRequestId(c.req.header("X-Request-ID")),
  })

  await next()
  c.header("X-Request-ID", requestId)
  if (c.env?.APP_OPERATION_LOGS === "1" || c.env?.OPERATION_LOGS === "1") {
    logOperation({
      metrics: c.env.OPERATION_METRICS,
      path: c.req.path,
      route: c.req.routePath,
      all: c.env.OPERATION_LOGS === "1",
      requestId,
      ray: c.req.header("cf-ray"),
      status: c.res.status,
      started,
    })
  }
})
