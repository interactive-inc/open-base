import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { toHttpException } from "@/lib/to-http-exception"
import { ReadOpportunityAggregate } from "@open-base/core/commerce/opportunity/interface/queries/read-opportunity-aggregate"
import { opportunityConditions } from "@/api/http/commerce/opportunity-conditions"

// @authorization permission - 在籍と商談を読む権限を集計時にも確かめる
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", opportunityConditions),
  async (c) => {
    const actor = await c.var.requireEmployedActor("opportunity:read")
    const conditions = c.req.valid("query")
    const results = await new ReadOpportunityAggregate(withRevisionAccess(c, actor)).execute([
      conditions,
    ])
    if (results instanceof Error) {
      throw toHttpException(results)
    }
    return c.json({ conditions, data: results[0] })
  },
)
