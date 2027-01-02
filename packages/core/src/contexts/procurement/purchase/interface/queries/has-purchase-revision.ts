import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { purchaseCatalogRevisions as purchases } from "@open-base/core/database/schema/procurement/purchase"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ id: string; revision: number }>

/** 購買のその版が記録されているか。購買の内容は返さない。 */
export class HasPurchaseRevision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${purchases}
      WHERE ${purchases.recordId} = ${props.id} AND ${purchases.revision} = ${props.revision})`,
    )
  }
}
