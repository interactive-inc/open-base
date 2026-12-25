import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { campaignMembers as members } from "@open-base/core/database/schema/marketing/campaign"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { CampaignBranchesSql } from "@open-base/core/marketing/campaign/interface/queries/campaign-branches-sql"

const rowSchema = z.object({
  campaign_id: z.string(),
  members: z.number(),
  pending: z.number(),
  working: z.number(),
  done: z.number(),
  responded: z.number(),
})

type Props = Readonly<{ ids: readonly string[] }>

/**
 * キャンペーンごとの、名簿の人数、状態ごとの人数、反応があった人数。下に置いたキャンペーンの名簿も、何段でも足す。
 * 同じ相手が下の二つのキャンペーンに居れば二人と数える。名簿が無いか、記録されていないキャンペーンは全て0にする。
 */
export class ReadCampaignSummaries {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const branches = new CampaignBranchesSql().execute({ ids: props.ids })

    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT branch.root AS campaign_id, count(member.record_id) AS members,
              count(*) FILTER (WHERE member.status = 'pending') AS pending,
              count(*) FILTER (WHERE member.status = 'working') AS working,
              count(*) FILTER (WHERE member.status = 'done') AS done,
              count(member.responded_on) AS responded
            FROM (${branches}) branch LEFT JOIN ${members} member ON member.campaign_id = branch.id
            GROUP BY branch.root ORDER BY branch.root`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => rowSchema.parse(row))
  }
}
