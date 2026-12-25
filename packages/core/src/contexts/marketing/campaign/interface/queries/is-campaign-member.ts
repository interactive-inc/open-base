import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { campaignMembers as members } from "@open-base/core/database/schema/marketing/campaign"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ type: "lead" | "person"; id: string }>

/** リードか社外の人物が、どれかのキャンペーンの名簿に居るか。 */
export class IsCampaignMember {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${members}
        WHERE ${members.type} = ${props.type} AND ${members.recordId} = ${props.id})`,
    )
  }
}
