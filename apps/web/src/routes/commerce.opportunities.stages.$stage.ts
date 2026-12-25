import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteOpportunityStage } from "@open-base/core/commerce/opportunity/application/delete-opportunity-stage"
import { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"

const params = z.strictObject({ stage: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と商談台帳の変更権限を検査し、読んだ最新の版で商談の段階を全ての版ごと消す。商談のどれかの版が指す段階はtriggerが断る
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("opportunity:write", "opportunity:read")
    const context = withRevisionAccess(c, actor)
    const opportunityStageRepository = new OpportunityStageRepository(context)
    const deleteOpportunityStage = new DeleteOpportunityStage(context, {
      opportunityStageRepository,
    })
    const result = await deleteOpportunityStage.execute({
      id: c.req.valid("param").stage,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
