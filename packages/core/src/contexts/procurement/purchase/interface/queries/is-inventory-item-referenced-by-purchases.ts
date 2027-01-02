import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { purchaseCatalogRevisions as revisions } from "@open-base/core/database/schema/procurement/purchase"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ itemId: string }>

/** 購買のどれかの版の明細が、在庫の品目を指しているか。 */
export class IsInventoryItemReferencedByPurchases {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${revisions} recorded, json_each(recorded.snapshot_json, '$.lines') line
        WHERE json_extract(line.value, '$.item_id') = ${props.itemId})`,
    )
  }
}
