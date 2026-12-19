import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { requireAvailableFacility } from "@open-base/core/asset/equipment/interface/queries/require-available-facility"
import { requireUnbookedFacility } from "@open-base/core/asset/booking/interface/queries/require-unbooked-facility"

export async function prepareAssetActor(
  c: Context<HonoEnv>,
  permission: `${"equipment" | "booking"}:${"read" | "write"}`,
) {
  const actor = await prepareEmployedActor(c, permission)
  if (
    !actor.permissionKeys.has("equipment:read") ||
    (permission.startsWith("booking:") && !actor.permissionKeys.has("booking:read"))
  )
    throw new HTTPException(403, { message: "permission_required" })
  return {
    ...actor,
    available: (id: string) => requireAvailableFacility(actor.db, id),
    unbooked: (id: string) => requireUnbookedFacility(actor.db, id, actor.now),
  }
}
