import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { purchaseCatalogRevisions as purchases } from "@open-base/core/database/schema/procurement/purchase"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ ids: readonly string[] }>

/** 渡した購買が全て記録されているか。件数によらず一度に確かめ、購買の内容は返さない。 */
export class AreKnownPurchases {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(props.ids)}) wanted
      WHERE NOT EXISTS (SELECT 1 FROM ${purchases} WHERE ${purchases.recordId} = wanted.value))`,
    )
  }
}
