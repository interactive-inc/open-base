import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { inventoryItemRevisions as items } from "@open-base/core/database/schema/commerce/inventory/inventory"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  offeringId: string
}>

/** 在庫の品目のどれかの版が、その商品・サービスを指しているか。 */
export class IsOfferingReferencedByInventory {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${items}
      WHERE json_extract(${items.snapshotJson}, '$.offering.id') = ${props.offeringId})`,
    )
  }
}
