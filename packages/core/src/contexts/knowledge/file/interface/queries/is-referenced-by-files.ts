import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { fileLinks as links } from "@open-base/core/database/schema/knowledge/file"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ type: string; id: string }>

/** 記録にファイルが付いているか。消してよい記録かを確かめる入口が使う。 */
export class IsReferencedByFiles {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${links} WHERE ${links.type} = ${props.type} AND ${links.recordId} = ${props.id})`,
    )
  }
}
