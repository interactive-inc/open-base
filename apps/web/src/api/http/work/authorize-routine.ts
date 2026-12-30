import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { AuthorizeRoutine } from "@open-base/core/work/routine/interface/queries/authorize-routine"

/** 要求の主体が定型業務の権限を持つかを確かめる。`c.var.authorizeRoutine` の標準の実装。 */
export function authorizeRoutine(
  c: Context<HonoEnv>,
  permission: "routine:read" | "routine:manage" | "routine:record",
) {
  const authentication = c.var.bearerReadAuthentication
  if (!authentication) {
    throw new HTTPException(401)
  }
  return new AuthorizeRoutine(c).execute({ permission, authentication })
}
