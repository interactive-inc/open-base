import { requireKnownParties } from "@open-base/core/external/counterparty/interface/queries/require-known-parties"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { HTTPException } from "hono/http-exception"

export async function prepareContactActor(
  c: Context<HonoEnv>,
  permission: "contact:read" | "contact:write",
) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("contact:read") || !actor.permissionKeys.has("counterparty:read"))
    throw new HTTPException(403, { message: "permission_required" })
  return {
    ...actor,
    requireParties: (ids: readonly string[]) => requireKnownParties(actor.db, ids),
  }
}
