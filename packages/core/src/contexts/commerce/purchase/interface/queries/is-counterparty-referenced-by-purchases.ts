import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { purchaseCatalogRevisions } from "@open-base/core/database/schema/commerce/purchase/purchases"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  counterpartyId: string
}>

/** 購買のどれかの版が取引先を指しているか。 */
export class IsCounterpartyReferencedByPurchases {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${purchaseCatalogRevisions}
      WHERE json_extract(${purchaseCatalogRevisions.snapshotJson}, '$.counterparty_id') = ${props.counterpartyId})`,
    )
  }
}
