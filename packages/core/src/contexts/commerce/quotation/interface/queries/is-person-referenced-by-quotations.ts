import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/commerce/quotation"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  personId: string
}>

/** 社外の人物が、見積のどれかの版の宛先か。 */
export class IsPersonReferencedByQuotations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${quotationCatalogRevisions}
      WHERE json_extract(${quotationCatalogRevisions.snapshotJson}, '$.recipient_person_id') = ${props.personId})`,
    )
  }
}
