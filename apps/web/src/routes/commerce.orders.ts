import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { VerifyRequestApproval } from "@/api/http/verify-request-approval"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { CommerceOrderReferences } from "@/api/http/commerce/order-references"
import { orderInputSchema } from "@/api/http/commerce/order-input"
import { RecordOrder } from "@open-base/core/commerce/order/application/record-order"
import { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と受注台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "order:read",
      "quotation:read",
      "opportunity:read",
    )
    const context = withRevisionAccess(c, actor)
    const repository = new OrderRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と受注台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", orderInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "order:write",
      "order:read",
      "quotation:read",
      "opportunity:read",
    )
    const references = new CommerceOrderReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const repository = new OrderRepository(context)
    const approval = new VerifyRequestApproval(c)
    const recordOrder = new RecordOrder(context, {
      orderRepository: repository,
      approval,
      references,
    })
    const result = await recordOrder.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      procedure: c.env.SALES_QUOTATION_PROCEDURE,
      at: actor.now,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
