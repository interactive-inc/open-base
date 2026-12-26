import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { permittedFileLinkTypes } from "@/api/http/knowledge/permitted-file-link-types"
import { ReadFileLinkTypes } from "@open-base/core/knowledge/file/interface/queries/read-file-link-types"

/**
 * ファイルが付いている記録の種類（`all`）と、そのうち読める種類（`visible`）。読める種類が一つも無いファイルは、無いファイルと
 * 同じ404で断る。
 */
export async function readVisibleFileLinkTypes(c: Context<HonoEnv>, fileId: string) {
  const all = await new ReadFileLinkTypes(c).execute({ fileId })

  const visible = permittedFileLinkTypes(c, c.var.permissions, "read").filter((type) =>
    all.includes(type),
  )

  if (visible.length === 0) {
    throw new HTTPException(404, { message: "file_not_found" })
  }

  return { all, visible }
}
