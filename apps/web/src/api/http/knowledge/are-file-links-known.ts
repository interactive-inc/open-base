import type { z } from "zod"
import { fileLinkOwners } from "@/api/http/knowledge/file-link-owners"
import { fileLinkSchema } from "@/api/http/knowledge/file-link.schema"
import type { Context } from "@open-base/core/lib/database/execution-context"

/** 付ける記録が全てあるか。件数によらず、種類ごとに一度だけ問い合わせる。 */
export async function areFileLinksKnown(
  c: Context,
  links: ReadonlyArray<z.infer<typeof fileLinkSchema>>,
) {
  const known = await Promise.all(
    fileLinkSchema.shape.type.options.map((type) => {
      const ids = links.filter((link) => link.type === type).map((link) => link.id)

      return ids.length === 0 || new fileLinkOwners[type].known(c).execute({ ids })
    }),
  )

  return !known.includes(false)
}
