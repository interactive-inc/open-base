import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { hiddenProjectIds } from "@/api/http/knowledge/hidden-project-ids"
import { permittedFileLinkTypes } from "@/api/http/knowledge/permitted-file-link-types"
import { ReadFileLinkTypes } from "@open-base/core/knowledge/file/interface/queries/read-file-link-types"

/**
 * ファイルが付いている記録の種類（`all`）と、そのうち読める種類（`visible`）。読める種類が一つも無いファイルは、無いファイルと
 * 同じ404で断る。
 */
export async function readVisibleFileLinkTypes(
  c: Context<HonoEnv>,
  fileId: string,
  writer?: RevisionAccess & Readonly<{ permissionKeys: ReadonlySet<string> }>,
) {
  // 付け外しでは、元の記録を読む権限と付け先を直す権限を同じ再認可の結果から取る。
  const permitted = permittedFileLinkTypes(c, writer?.permissionKeys ?? c.var.permissions, "read")
  const writable = writer ? permittedFileLinkTypes(c, writer.permissionKeys, "write") : []
  const actor =
    writer ??
    (permitted.includes("project") ? await c.var.requireEmployedActor("project:read") : null)
  const context = actor ? withRevisionAccess(c, actor) : c
  const all = await new ReadFileLinkTypes(context).execute({
    hiddenProjectIds,
    fileId,
    visibleTypes: writer ? writable : permitted,
  })
  const visible = permitted.filter((type) => all.includes(type))

  if (visible.length === 0) {
    throw new HTTPException(404, { message: "file_not_found" })
  }

  return { all, visible, writable }
}
