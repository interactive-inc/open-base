import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import type { ReviewContext } from "@open-base/core/talent/review/interface/ports/review-context"

export function reviewContext(c: Context<HonoEnv>): ReviewContext {
  c.header("Cache-Control", "no-store")
  const session = c.var.session,
    authentication = c.var.bearerReadAuthentication
  if (session === null || session === undefined || authentication === undefined) {
    throw new HTTPException(401, { message: "authentication required" })
  }
  const at = c.var.now()
  return {
    env: c.env,
    var: c.var,
    actor: { accountId: session.accountId, employeeId: session.employeeId, authentication },
    now: () => at,
  }
}
