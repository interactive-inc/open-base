import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ReadCampaignSummaries } from "@open-base/core/marketing/campaign/interface/queries/read-campaign-summaries"

const id = z.uuid().lowercase()

const querySchema = z.strictObject({
  /** 繰り返すと、キャンペーンごとに返す。一覧の一頁と同じ件数まで受け付け、一回の集計の長さを抑える。 */
  campaign_id: z.union([id.transform((value) => [value]), z.array(id).min(1).max(100)]),
})

// @authorization permission - 在籍とキャンペーンの参照権限を検査し、名簿の人数だけを返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("campaign:read")
    const context = withRevisionAccess(c, actor)
    const data = await new ReadCampaignSummaries(context).execute({
      ids: c.req.valid("query").campaign_id,
    })
    return c.json({ data })
  },
)
