import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/commerce/quotation/quotations"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  counterpartyId: string
}>

/** 見積のどれかの版が取引先を指しているか。 */
export class IsCounterpartyReferencedByQuotations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${quotationCatalogRevisions}
      WHERE json_extract(${quotationCatalogRevisions.snapshotJson}, '$.customer_id') = ${props.counterpartyId})`,
    )
  }
}
