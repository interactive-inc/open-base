import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { quotationCatalogRevisions as quotations } from "@open-base/core/database/schema/commerce/quotation/quotations"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  offeringId: string
}>

/** 見積のどれかの版が、その商品・サービスを指しているか。 */
export class IsOfferingReferencedByQuotations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${quotations}, json_each(${quotations.snapshotJson}, '$.lines') line
      WHERE json_extract(line.value, '$.offering_id') = ${props.offeringId})`,
    )
  }
}
