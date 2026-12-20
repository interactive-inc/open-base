import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareCommerceActor } from "@/api/http/prepare-commerce-actor"
import { deleteOpportunity } from "@open-base/core/commerce/opportunity/application/delete-opportunity"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ opportunity: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と商談台帳の変更権限を検査し、読んだ最新の版で商談を全ての版ごと消す。営業活動、見積、受注、営業目標の見込みの写しからの参照が残れば断り、版と参照を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await prepareCommerceActor(c, "opportunity:write")
    const result = await deleteOpportunity(
      new OpportunityRepository(actor),
      { id: c.req.valid("param").opportunity, ...c.req.valid("query") },
      actor.opportunityDeletion,
    )
    if (typeof result === "string")
      throw new HTTPException(/_(not_found|unavailable)$/.test(result) ? 404 : 409, {
        message: result,
      })
    return c.json(result)
  },
)
