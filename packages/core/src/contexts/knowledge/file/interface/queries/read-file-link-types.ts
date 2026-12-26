import type { Context } from "@open-base/core/lib/database/execution-context"
import { eq } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { fileLinks as links } from "@open-base/core/database/schema/knowledge/file"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{ fileId: string }>

/** ファイルが付いている記録の種類。無いファイルでは空。だれに見せてよいかを、入口が種類ごとの持ち主の権限で決める。 */
export class ReadFileLinkTypes {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<ReadonlyArray<string>> {
    const found = await toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .selectDistinct({ type: links.type })
        .from(links)
        .where(eq(links.fileId, props.fileId)),
    ).all<{ type: string }>()

    return found.results.map((row) => row.type)
  }
}
