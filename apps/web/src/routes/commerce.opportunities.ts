import { saveOpportunity } from "@open-base/core/commerce/opportunity/application/save-opportunity"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareCommerceActor } from "@/api/http/prepare-commerce-actor"
import { opportunityCommandSchema } from "@open-base/core/commerce/opportunity/domain/opportunity-command"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と商談台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareCommerceActor(c, "opportunity:read")
    const repository = new OpportunityRepository(actor)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と商談台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", opportunityCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareCommerceActor(c, "opportunity:write")
    const repository = new OpportunityRepository(actor)
    const result = await saveOpportunity(repository, command, key.data, actor.requireCustomer)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
