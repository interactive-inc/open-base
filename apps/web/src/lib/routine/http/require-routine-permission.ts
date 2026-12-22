import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { HTTPException } from "hono/http-exception"
import { factory } from "@/api/http/factory"
import { AuthorizeRoutine } from "@open-base/core/work/routine/interface/queries/authorize-routine"

export function requireRoutinePermission(
  permission: "routine:read" | "routine:manage" | "routine:record",
) {
  return factory.createMiddleware(async (c, next) => {
    c.header("Cache-Control", "no-store")
    const authentication = c.var.bearerReadAuthentication
    if (!authentication) throw new HTTPException(401)
    const authorizeRoutine = new AuthorizeRoutine(c)
    const access = await authorizeRoutine.execute({
      permission,
      authentication,
      requestId: c.var.auditContext.requestId,
    })
    // 権限を確かめられない失敗は、理由の文字列を応答の error に出さない。
    if (access instanceof ApplicationError)
      throw new HTTPException(toHttpException(access).status, { cause: access })
    c.set("routineAccess", access)
    await next()
  })
}
