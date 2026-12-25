import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions as opportunities } from "@open-base/core/database/schema/commerce/opportunity"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

/** 指す記録の種類ごとの項目。束縛した値で渡すと索引が使われないので、文に直に書く。 */
const reference = {
  lead: sql`'$.lead_id'`,
  campaign: sql`'$.campaign_id'`,
} as const

type Props = Readonly<{ type: keyof typeof reference; id: string }>

/** リードかキャンペーンを、どれかの商談の最新の版が指しているか。指し直すか外した商談の前の版は数えない。 */
export class IsReferencedByOpportunities {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${opportunities} current
      WHERE json_extract(current.snapshot_json, ${reference[props.type]}) = ${props.id}
        AND current.revision = (SELECT max(latest.revision) FROM ${opportunities} latest WHERE latest.record_id = current.record_id))`,
    )
  }
}
