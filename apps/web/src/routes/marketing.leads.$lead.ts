import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsReferencedByActivities } from "@open-base/core/commerce/activity/interface/queries/is-referenced-by-activities"
import { IsReferencedByOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/is-referenced-by-opportunities"
import { IsCampaignMember } from "@open-base/core/marketing/campaign/interface/queries/is-campaign-member"
import { IsReferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/is-referenced-by-inquiries"
import { IsReferencedByFiles } from "@open-base/core/knowledge/file/interface/queries/is-referenced-by-files"
import { DeleteLead } from "@open-base/core/marketing/lead/application/delete-lead"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"

const params = z.strictObject({ lead: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍とリードの変更権限を検査し、読んだ最新の版でリードを全ての版ごと消す。断られた記録か宣伝のメールの同意を持つリード、別のリードが残した方として指すリード、キャンペーンの名簿に居るリード、活動が指すリード、商談か問い合わせの最新の版が指すリード、ファイルが付いたリードは断り、版を削除と同じバッチで照合して、氏名や番号を入れずに消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("lead:write", "lead:read")
    const context = withRevisionAccess(c, actor)
    const leadRepository = new LeadRepository(context)
    const deleteLead = new DeleteLead(context, { leadRepository })
    const id = c.req.valid("param").lead
    const result = await deleteLead.execute({
      id,
      ...c.req.valid("query"),
      isReferenced:
        (await new IsCampaignMember(context).execute({ type: "lead", id })) ||
        (await new IsReferencedByActivities(context).execute({ type: "lead", id })) ||
        (await new IsReferencedByOpportunities(context).execute({ type: "lead", id })) ||
        (await new IsReferencedByInquiries(context).execute({ type: "lead", id })) ||
        (await new IsReferencedByFiles(context).execute({ type: "lead", id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
