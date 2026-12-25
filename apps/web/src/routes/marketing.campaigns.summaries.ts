import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { isFeatureReadable } from "@/api/http/features/is-feature-readable"
import { ReadCampaignOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-campaign-opportunities"
import { CampaignBranchesSql } from "@open-base/core/marketing/campaign/interface/queries/campaign-branches-sql"
import { ReadCampaignSummaries } from "@open-base/core/marketing/campaign/interface/queries/read-campaign-summaries"

const id = z.uuid().lowercase()

const querySchema = z.strictObject({
  /** 繰り返すと、キャンペーンごとに返す。一覧の一頁と同じ件数まで受け付け、一回の集計の長さを抑える。 */
  campaign_id: z.union([id.transform((value) => [value]), z.array(id).min(1).max(100)]),
})

// @authorization permission - 在籍とキャンペーンの参照権限を検査し、名簿の人数と、商談を読める人にだけ商談の数と額を返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("campaign:read")
    const context = withRevisionAccess(c, actor)
    const ids = c.req.valid("query").campaign_id
    const summaries = await new ReadCampaignSummaries(context).execute({ ids })
    const branches = new CampaignBranchesSql()
    const opportunities = isFeatureReadable(c, actor, "opportunity")
      ? await new ReadCampaignOpportunities(context).execute({
          campaigns: branches.execute({ ids }),
        })
      : null
    return c.json({
      data: summaries.map((summary) => ({
        ...summary,
        opportunities: opportunities?.get(summary.campaign_id) ?? null,
      })),
    })
  },
)
