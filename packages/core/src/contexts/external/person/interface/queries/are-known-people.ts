import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { personRevisions as people } from "@open-base/core/database/schema/external/person"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ ids: readonly string[] }>

/** 渡した人物が全て記録されているか。件数によらず一度に確かめ、人物の内容は返さない。 */
export class AreKnownPeople {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(props.ids)}) wanted
      WHERE NOT EXISTS (SELECT 1 FROM ${people} WHERE ${people.recordId} = wanted.value))`,
    )
  }
}
