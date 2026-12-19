import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareCommerceActor } from "@/api/http/prepare-commerce-actor"
import { orderCommandSchema } from "@open-base/core/commerce/order/domain/order-command"
import { saveOrder } from "@open-base/core/commerce/order/application/save-order"
import { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と受注台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareCommerceActor(c, "order:read")
    const repository = new OrderRepository(actor)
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
  zValidator("json", orderCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareCommerceActor(c, "order:write")
    const repository = new OrderRepository(actor)
    const result = await saveOrder(repository, command, key.data, actor.requireApproval)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
