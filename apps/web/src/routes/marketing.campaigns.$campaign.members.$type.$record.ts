import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RemoveCampaignMember } from "@open-base/core/marketing/campaign/application/remove-campaign-member"
import { CampaignMemberRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign-member.repository"

const params = z.strictObject({
  campaign: z.uuid().lowercase(),
  type: z.enum(["lead", "person"]),
  record: z.uuid().lowercase(),
})
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍とキャンペーンの参照と変更の権限を検査し、読んだ番号が今も同じ一人だけを名簿から外す。番号を削除と同じバッチで照合する
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("campaign:write", "campaign:read")
    const context = withRevisionAccess(c, actor)
    const campaignMemberRepository = new CampaignMemberRepository(context)
    const removeCampaignMember = new RemoveCampaignMember(context, { campaignMemberRepository })
    const result = await removeCampaignMember.execute({
      campaign_id: c.req.valid("param").campaign,
      type: c.req.valid("param").type,
      id: c.req.valid("param").record,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
