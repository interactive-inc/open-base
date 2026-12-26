import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsReferencedByActivities } from "@open-base/core/commerce/activity/interface/queries/is-referenced-by-activities"
import { IsReferencedByOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/is-referenced-by-opportunities"
import { IsReferencedByFiles } from "@open-base/core/knowledge/file/interface/queries/is-referenced-by-files"
import { DeleteCampaign } from "@open-base/core/marketing/campaign/application/delete-campaign"
import { CampaignRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign.repository"

const params = z.strictObject({ campaign: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍とキャンペーンの変更権限を検査し、読んだ最新の版でキャンペーンを全ての版ごと消す。下にほかのキャンペーンを置いたもの、活動が指すもの、商談の最新の版が指すもの、ファイルが付いたものは断る
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("campaign:write", "campaign:read")
    const context = withRevisionAccess(c, actor)
    const campaignRepository = new CampaignRepository(context)
    const deleteCampaign = new DeleteCampaign(context, { campaignRepository })
    const id = c.req.valid("param").campaign
    const result = await deleteCampaign.execute({
      id,
      ...c.req.valid("query"),
      isReferenced:
        (await new IsReferencedByActivities(context).execute({ type: "campaign", id })) ||
        (await new IsReferencedByOpportunities(context).execute({ type: "campaign", id })) ||
        (await new IsReferencedByFiles(context).execute({ type: "campaign", id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
