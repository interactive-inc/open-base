import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { purchaseCatalogRevisions } from "@open-base/core/database/schema/procurement/purchase"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  personId: string
}>

/** 社外の人物が、購買のどれかの版の宛先か。 */
export class IsPersonReferencedByPurchases {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${purchaseCatalogRevisions}
      WHERE json_extract(${purchaseCatalogRevisions.snapshotJson}, '$.recipient_person_id') = ${props.personId})`,
    )
  }
}
