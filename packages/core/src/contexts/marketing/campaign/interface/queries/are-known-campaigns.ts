import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { campaignRevisions as campaigns } from "@open-base/core/database/schema/marketing/campaign"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ ids: readonly string[] }>

/** 渡したキャンペーンが全て記録されているか。件数によらず一度に確かめ、キャンペーンの内容は返さない。 */
export class AreKnownCampaigns {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(props.ids)}) wanted
      WHERE NOT EXISTS (SELECT 1 FROM ${campaigns} WHERE ${campaigns.recordId} = wanted.value))`,
    )
  }
}
