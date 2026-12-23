import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import { inventoryStocktakeInputSchema } from "@/api/http/commerce/inventory-stocktake-input"
import { RecordInventoryStocktake } from "@open-base/core/commerce/inventory/application/record-inventory-stocktake"
import { InventoryStocktakeRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-stocktake.repository"

/** 記録の識別子と置き場で絞る。本文では検索しない。 */
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    location_id: z.uuid().lowercase().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と在庫の参照権限を検査し、棚卸の版を返す前に読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inventory:read")
    const context = withRevisionAccess(c, actor)
    const inventoryStocktakeRepository = new InventoryStocktakeRepository(context)
    const query = c.req.valid("query")
    const data = await inventoryStocktakeRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と棚卸を記録する権限を検査し、確定する版では数えた日の帳簿の数との差の調整を同じ保存で足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", inventoryStocktakeInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("inventory:stocktake", "inventory:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const inventoryStocktakeRepository = new InventoryStocktakeRepository(context)
    const inventoryItemRepository = new InventoryItemRepository(context)
    const inventoryLocationRepository = new InventoryLocationRepository(context)
    const recordInventoryStocktake = new RecordInventoryStocktake(context, {
      inventoryStocktakeRepository,
      inventoryItemRepository,
      inventoryLocationRepository,
      inventoryEntryAdapter: new InventoryEntryAdapter(context),
    })
    const result = await recordInventoryStocktake.execute({
      ...command,
      key: key.data,
      today,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
