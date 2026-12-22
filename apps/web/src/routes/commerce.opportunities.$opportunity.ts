import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { CommerceReferences } from "@/api/http/commerce/commerce-references"
import { DeleteOpportunity } from "@open-base/core/commerce/opportunity/application/delete-opportunity"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"

const params = z.strictObject({ opportunity: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と商談台帳の変更権限を検査し、読んだ最新の版で商談を全ての版ごと消す。営業活動、見積、受注、営業目標の見込みの写しからの参照が残れば断り、版と参照を削除と同じバッチで照合する
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("opportunity:write", "opportunity:read")
    const references = new CommerceReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const opportunityRepository = new OpportunityRepository(context)
    const deleteOpportunity = new DeleteOpportunity(context, {
      opportunityRepository,
      ...references.opportunityDeletion,
    })
    const result = await deleteOpportunity.execute({
      id: c.req.valid("param").opportunity,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
