import type { HiddenProjectIds } from "@open-base/core/knowledge/file/domain/values/hidden-project-ids.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { FileAccessAdapter } from "@open-base/core/knowledge/file/infrastructure/adapters/file-access.adapter"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { fileLinks as links } from "@open-base/core/database/schema/knowledge/file"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  fileId: string
  visibleTypes?: ReadonlyArray<string>
  /** 本人に見せない案件を選ぶ。案件の決まりは案件の側が持つので、入口が渡す。 */
  hiddenProjectIds: HiddenProjectIds
}>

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
        .where(
          and(
            eq(links.fileId, props.fileId),
            props.visibleTypes &&
              new FileAccessAdapter(this.c).allows(
                sql`${links.fileId}`,
                props.visibleTypes,
                props.hiddenProjectIds,
              ),
          ),
        ),
    ).all<{ type: string }>()

    return found.results.map((row) => row.type)
  }
}
