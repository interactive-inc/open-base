import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { screeningRevisions as screenings } from "@open-base/core/database/schema/external/screening"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ ids: readonly string[] }>

/** 渡した取引前の確認が全て記録されているか。件数によらず一度に確かめ、確認の内容は返さない。 */
export class AreKnownScreenings {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(props.ids)}) wanted
      WHERE NOT EXISTS (SELECT 1 FROM ${screenings} WHERE ${screenings.recordId} = wanted.value))`,
    )
  }
}
