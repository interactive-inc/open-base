import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"

export type OrganizationPermission =
  | "organization:read"
  | "organization:write"
  | "organization:note:read"
  | "organization:note:write"

/**
 * 社外の組織の主体。在籍と権限をSystemとCompanyで確かめる。組織の参照の権限を、変更とメモの読み書きの前提にし、
 * メモの書き込みにはメモを読む権限も求める。組織図の既定の日は会社の時間帯の今日にする。
 */
export async function prepareOrganizationActor(
  c: Context<HonoEnv>,
  permission: OrganizationPermission,
) {
  const actor = await prepareEmployedActor(c, permission)
  const has = (key: string) => actor.permissionKeys.has(key)
  if (
    !has("organization:read") ||
    (permission === "organization:note:write" && !has("organization:note:read"))
  )
    throw new HTTPException(403, { message: "permission_required" })
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  return { ...actor, today }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function organizationFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
