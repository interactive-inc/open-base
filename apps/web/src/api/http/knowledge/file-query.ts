import { fileLinkSchema } from "@/api/http/knowledge/file-link.schema"
import { z } from "zod"

const page = {
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}

/** 一つの記録に付いたファイルか、一つのファイルを選ぶ。だれの物かを決めずに、全てのファイルを並べることはしない。 */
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
    ...page,
  }),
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
