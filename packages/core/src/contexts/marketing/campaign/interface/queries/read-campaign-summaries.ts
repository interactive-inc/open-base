import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import {
  campaignMembers as members,
  campaignRevisions as campaigns,
} from "@open-base/core/database/schema/marketing/campaign"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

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
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`WITH RECURSIVE placed(root, id) AS (
              SELECT value, value FROM json_each(${JSON.stringify(props.ids)})
              UNION
              SELECT placed.root, child.record_id FROM placed
              JOIN ${campaigns} child ON json_extract(child.snapshot_json, '$.parent_id') = placed.id
              WHERE child.revision = (SELECT max(latest.revision) FROM ${campaigns} latest WHERE latest.record_id = child.record_id)
            )
            SELECT placed.root AS campaign_id, count(member.record_id) AS members,
              count(*) FILTER (WHERE member.status = 'pending') AS pending,
              count(*) FILTER (WHERE member.status = 'working') AS working,
              count(*) FILTER (WHERE member.status = 'done') AS done,
              count(member.responded_on) AS responded
            FROM placed LEFT JOIN ${members} member ON member.campaign_id = placed.id
            GROUP BY placed.root ORDER BY placed.root`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => rowSchema.parse(row))
  }
}
