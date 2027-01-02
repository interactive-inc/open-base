import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { purchaseCatalogRevisions as revisions } from "@open-base/core/database/schema/procurement/purchase"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ projectId: string }>

/** 購買のどれかの版の明細が、案件を指しているか。 */
export class IsProjectReferencedByPurchases {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${revisions} recorded, json_each(recorded.snapshot_json, '$.lines') line
        WHERE json_extract(line.value, '$.project_id') = ${props.projectId})`,
    )
  }
}
