import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { fileLinkOwners } from "@/api/http/knowledge/file-link-owners"
import { permittedFileLinkTypes } from "@/api/http/knowledge/permitted-file-link-types"

/**
 * 渡した種類の記録を全て読めるか、全て直せる、在籍する人だけを通す。ファイルは自分の権限を持たず、付いた記録の権限で扱う。
 * どの種類が足りないかは、見えない付け先があることを知らせるので答えない。
 */
export async function requireFileLinkAccess(
  c: Context<HonoEnv>,
  action: "read" | "write",
  types: ReadonlyArray<string>,
) {
  const permitted = permittedFileLinkTypes(c, c.var.permissions, action).filter((type) =>
    types.includes(type),
  )

  const keys = permitted.flatMap((type) => [
    ...(action === "write" ? [fileLinkOwners[type].write] : []),
    ...fileLinkOwners[type].read,
  ])

  if (keys[0] === undefined || types.some((type) => !permitted.some((held) => held === type))) {
    throw new HTTPException(403, { message: "file_link_forbidden" })
  }

  return c.var.requireEmployedActor(keys[0], ...keys.slice(1))
}
