import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordOffering } from "@open-base/core/catalog/offering/application/record-offering"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { offeringInputSchema } from "@/api/http/catalog/offering-input"
import { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import { PriceListRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/price-list.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { recordIdsSchema } from "@/api/http/record-ids.schema"

// @authorization permission - 在籍と商品・サービス台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema.safeExtend({ ids: recordIdsSchema.optional() })),
  async (c) => {
    const repository = new OfferingRepository(
      withRevisionAccess(c, await c.var.requireEmployedActor("offering:read")),
    )
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と商品・サービス台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", offeringInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const context = withRevisionAccess(c, await c.var.requireEmployedActor("offering:write"))
    const offeringRepository = new OfferingRepository(context)
    const priceListRepository = new PriceListRepository(context)
    const recordOffering = new RecordOffering(context, { offeringRepository, priceListRepository })
    const result = await recordOffering.execute({
      ...command,
      key: key.data,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
