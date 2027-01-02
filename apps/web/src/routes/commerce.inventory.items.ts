import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import { IsProductRevisionRegistered } from "@open-base/core/catalog/offering/interface/queries/is-product-revision-registered"
import { inventoryItemInputSchema } from "@/api/http/commerce/inventory-item-input"
import { RecordInventoryItem } from "@open-base/core/inventory/inventory/application/record-inventory-item"
import { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"

// @authorization permission - 在籍と在庫の参照権限を検査し、品目の版を返す前に読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema.safeExtend({ offering_id: z.uuid().lowercase().optional() }),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inventory:read")
    const context = withRevisionAccess(c, actor)
    const inventoryItemRepository = new InventoryItemRepository(context)
    const query = c.req.valid("query")
    const data = await inventoryItemRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と在庫の台帳の変更権限を検査し、指す商品の版が物品として台帳にあることを商品の参照権限で確かめて品目の版を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", inventoryItemInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("inventory:write", "inventory:read")
    requireReadableFeature(c, actor, {
      key: "offering",
      message: "offering_reference_forbidden",
    })
    const context = withRevisionAccess(c, actor)
    const inventoryItemRepository = new InventoryItemRepository(context)
    const recordInventoryItem = new RecordInventoryItem(context, {
      inventoryItemRepository,
      inventoryEntryAdapter: new InventoryEntryAdapter(context),
    })
    const result = await recordInventoryItem.execute({
      ...command,
      key: key.data,
      isOfferingRegistered: await new IsProductRevisionRegistered(context).execute({
        id: command.offering.id,
        revision: command.offering.revision,
      }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
