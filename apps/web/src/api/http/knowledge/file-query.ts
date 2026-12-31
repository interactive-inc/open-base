import { fileLinkSchema } from "@/api/http/knowledge/file-link.schema"
import { z } from "zod"

const page = {
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}

/** 最新の版の題名かファイル名の一部。 */
const search = z.string().trim().min(1)

/** 記録を指定しない一覧は、検索語を受け取ったときだけ返す。履歴は一つのファイルに限る。 */
export const fileQuerySchema = z.union([
  z.strictObject({
    /** `種類:ID` の形で書く。 */
    link: z
      .string()
      .transform((value) => {
        const matched = /^([a-z]+):(.+)$/.exec(value)
        return { type: matched?.[1], id: matched?.[2] }
      })
      .pipe(fileLinkSchema),
    search: search.optional(),
    ...page,
  }),
  z.strictObject({ search, ...page }),
  z.strictObject({
    id: z.uuid().lowercase(),
    /** 全ての版を返すか。 */
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    ...page,
  }),
])
