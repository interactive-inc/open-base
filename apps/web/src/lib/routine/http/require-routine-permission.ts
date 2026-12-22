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
    if (access === "unavailable") throw new HTTPException(503)
    if (access === "forbidden") throw new HTTPException(403)
    c.set("routineAccess", access)
    await next()
  })
}
