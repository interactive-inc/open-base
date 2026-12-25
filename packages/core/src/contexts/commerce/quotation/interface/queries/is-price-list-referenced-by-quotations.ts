import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/commerce/quotation"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  priceListId: string
}>

/** 見積のどれかの版が、その価格表を指しているか。 */
export class IsPriceListReferencedByQuotations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${quotationCatalogRevisions}
      WHERE json_extract(${quotationCatalogRevisions.snapshotJson}, '$.price_list_id') = ${props.priceListId})`,
    )
  }
}
