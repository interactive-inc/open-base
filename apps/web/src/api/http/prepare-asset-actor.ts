import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { requireAvailableFacility } from "@open-base/core/asset/equipment/interface/queries/require-available-facility"
import { requireUnbookedFacility } from "@open-base/core/asset/booking/interface/queries/require-unbooked-facility"
import { requireFacilityUnreferenced } from "@open-base/core/asset/booking/interface/queries/require-facility-unreferenced"

/**
 * 備品と施設予約の主体。施設を消すときは、施設予約の公開の文で、どの予約の版もその施設を指していないことを削除と同じ
 * バッチで確かめる。
 */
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
    unreferenced: (id: string) => [requireFacilityUnreferenced(actor.db, id)],
  }
}
