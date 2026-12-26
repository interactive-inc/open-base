import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { quotationCatalogRevisions as quotations } from "@open-base/core/database/schema/commerce/quotation"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ ids: readonly string[] }>

/** 渡した見積が全て記録されているか。件数によらず一度に確かめ、見積の内容は返さない。 */
export class AreKnownQuotations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(props.ids)}) wanted
      WHERE NOT EXISTS (SELECT 1 FROM ${quotations} WHERE ${quotations.recordId} = wanted.value))`,
    )
  }
}
