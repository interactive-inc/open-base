import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"

export type PersonPermission =
  | "person:read"
  | "person:write"
  | "person:note:read"
  | "person:note:write"

/**
 * 社外の人物の主体。在籍と権限をSystemとCompanyで確かめる。人物の参照の権限を、変更とメモの読み書きの前提にし、
 * 個人情報のメモの書き込みにはメモを読む権限も求める。
 */
export async function preparePersonActor(c: Context<HonoEnv>, permission: PersonPermission) {
  const actor = await prepareEmployedActor(c, permission)
  const has = (key: string) => actor.permissionKeys.has(key)
  if (!has("person:read") || (permission === "person:note:write" && !has("person:note:read")))
    throw new HTTPException(403, { message: "permission_required" })
  return actor
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function personFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
