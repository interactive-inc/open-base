import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { personRevisions as people } from "@open-base/core/database/schema/external/person"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{ ids: readonly string[] }>

/** 渡した人物が全て記録されているか。件数によらず一度に確かめ、人物の内容は返さない。 */
export class AreKnownPeople {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    const result = await this.c.env.DB.batch<{ matched: number }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT NOT EXISTS (
        SELECT 1 FROM json_each(${JSON.stringify(props.ids)}) wanted
        WHERE NOT EXISTS (SELECT 1 FROM ${people} WHERE ${people.recordId} = wanted.value)
      ) AS matched`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    return result[0]?.results[0]?.matched === 1
  }
}
