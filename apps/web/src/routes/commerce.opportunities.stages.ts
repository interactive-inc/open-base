import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { opportunityStageInputSchema } from "@/api/http/commerce/opportunity-stage-input"
import { RecordOpportunityStage } from "@open-base/core/commerce/opportunity/application/record-opportunity-stage"
import { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"

// @authorization permission - 在籍と商談台帳の参照権限を検査し、商談の段階を並び順に返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("opportunity:read")
    const context = withRevisionAccess(c, actor)
    const opportunityStageRepository = new OpportunityStageRepository(context)
    const query = c.req.valid("query")
    const data = await opportunityStageRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と、商談の段階を決める権限を検査し、段階の版を足す。商談の変更権限だけでは足せない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", opportunityStageInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("opportunity:stage", "opportunity:read")
    const context = withRevisionAccess(c, actor)
    const opportunityStageRepository = new OpportunityStageRepository(context)
    const recordOpportunityStage = new RecordOpportunityStage(context, {
      opportunityStageRepository,
    })
    const result = await recordOpportunityStage.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
