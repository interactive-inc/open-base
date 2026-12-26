import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsReferencedByActivities } from "@open-base/core/commerce/activity/interface/queries/is-referenced-by-activities"
import { IsOpportunityReferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/is-opportunity-referenced-by-quotations"
import { IsOpportunityReferencedByOrders } from "@open-base/core/commerce/order/interface/queries/is-opportunity-referenced-by-orders"
import { IsOpportunityReferencedBySignatures } from "@open-base/core/commerce/signature/interface/queries/is-opportunity-referenced-by-signatures"
import { IsOpportunityReferencedByTargetSnapshots } from "@open-base/core/commerce/target/interface/queries/is-opportunity-referenced-by-target-snapshots"
import { IsOpportunityReferencedByProjects } from "@open-base/core/work/project/interface/queries/is-opportunity-referenced-by-projects"
import { IsReferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/is-referenced-by-inquiries"
import { IsReferencedByFiles } from "@open-base/core/knowledge/file/interface/queries/is-referenced-by-files"
import { DeleteOpportunity } from "@open-base/core/commerce/opportunity/application/delete-opportunity"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"

const params = z.strictObject({ opportunity: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と商談台帳の変更権限を検査し、読んだ最新の版で商談を全ての版ごと消す。活動、問い合わせの最新の版、見積、受注、署名の記録、営業目標の見込みの写し、案件からの参照か、付いたファイルが残れば断る
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("opportunity:write", "opportunity:read")
    const context = withRevisionAccess(c, actor)
    const opportunityRepository = new OpportunityRepository(context)
    const deleteOpportunity = new DeleteOpportunity(context, {
      opportunityRepository,
    })
    const id = c.req.valid("param").opportunity
    const references = await Promise.all([
      new IsReferencedByActivities(context).execute({ type: "opportunity", id }),
      new IsReferencedByInquiries(context).execute({ type: "opportunity", id }),
      new IsOpportunityReferencedByQuotations(context).execute({ opportunityId: id }),
      new IsOpportunityReferencedByOrders(context).execute({ opportunityId: id }),
      new IsOpportunityReferencedBySignatures(context).execute({ opportunityId: id }),
      new IsOpportunityReferencedByTargetSnapshots(context).execute({ opportunityId: id }),
      new IsOpportunityReferencedByProjects(context).execute({ opportunityId: id }),
      new IsReferencedByFiles(context).execute({ type: "opportunity", id }),
    ])
    const result = await deleteOpportunity.execute({
      id,
      ...c.req.valid("query"),
      isReferenced: references.includes(true),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
