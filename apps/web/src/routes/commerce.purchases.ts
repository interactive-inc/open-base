import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { preparePurchaseActor } from "@/api/http/prepare-purchase-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { purchaseCommandSchema } from "@open-base/core/commerce/purchase/domain/purchase-command"
import { savePurchase } from "@open-base/core/commerce/purchase/application/save-purchase"
import { PurchaseRepository } from "@open-base/core/commerce/purchase/infrastructure/repositories/purchase.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と購買台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema
      .safeExtend({ due_by: z.iso.date().optional() })
      .refine((query) => !query.history || query.due_by === undefined),
  ),
  async (c) => {
    const actor = await preparePurchaseActor(c, "purchase:read")
    const repository = new PurchaseRepository(actor)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と購買台帳の変更権限を検査し、発注はSystemの承認、取引先と契約は同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", purchaseCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await preparePurchaseActor(c, "purchase:write")
    const repository = new PurchaseRepository(actor)
    const result = await savePurchase(repository, command, key.data, actor)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
