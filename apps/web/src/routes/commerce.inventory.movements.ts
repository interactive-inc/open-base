import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"
import { InventoryLocationRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-location.repository"
import { InventoryStocktakeRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-stocktake.repository"
import { IsOrderConfirmed } from "@open-base/core/sales/order/interface/queries/is-order-confirmed"
import { IsPurchaseReceived } from "@open-base/core/procurement/purchase/interface/queries/is-purchase-received"
import { ReadPurchaseReceivedItems } from "@open-base/core/procurement/purchase/interface/queries/read-purchase-received-items"
import { inventoryMovementInputSchema } from "@/api/http/commerce/inventory-movement-input"
import { RecordInventoryMovement } from "@open-base/core/inventory/inventory/application/record-inventory-movement"
import { InventoryMovementRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-movement.repository"

const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  item_id: z.uuid().lowercase().optional(),
  lot_number: z.string().trim().min(1).max(100).optional(),
  serial_number: z.string().trim().min(1).max(100).optional(),
  location_id: z.uuid().lowercase().optional(),
  purchase_id: z.uuid().lowercase().optional(),
  kind: z.enum(["receipt", "issue", "transfer", "adjustment"]).optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と在庫の参照権限を検査し、入出庫を返す前に読んだ識別子を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inventory:read")
    const context = withRevisionAccess(c, actor)
    const inventoryMovementRepository = new InventoryMovementRepository(context)
    const query = c.req.valid("query")
    const data = await inventoryMovementRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と入出庫を記録する権限を検査し、入庫が指す購買と出庫が指す受注の状態を各所有者の参照権限で確かめ、負の在庫と締めた期間を拒んで入出庫を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", inventoryMovementInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("inventory:movement", "inventory:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    if (command.kind === "receipt" && command.purchase_id !== null) {
      requireReadableFeature(c, actor, {
        key: "purchase",
        message: "purchase_reference_forbidden",
      })
    }
    if (command.kind === "issue" && command.order_id !== null) {
      requireReadableFeature(c, actor, { key: "order", message: "order_reference_forbidden" })
    }
    const context = withRevisionAccess(c, actor)
    const inventoryMovementRepository = new InventoryMovementRepository(context)
    const inventoryItemRepository = new InventoryItemRepository(context)
    const inventoryLocationRepository = new InventoryLocationRepository(context)
    const inventoryStocktakeRepository = new InventoryStocktakeRepository(context)
    const recordInventoryMovement = new RecordInventoryMovement(context, {
      inventoryMovementRepository,
      inventoryItemRepository,
      inventoryLocationRepository,
      inventoryStocktakeRepository,
      inventoryEntryAdapter: new InventoryEntryAdapter(context),
    })
    const result = await recordInventoryMovement.execute({
      ...command,
      key: key.data,
      today,
      isPurchaseReceived:
        command.kind === "receipt" &&
        command.purchase_id !== null &&
        (await new IsPurchaseReceived(context).execute({ id: command.purchase_id })),
      receivedItems:
        command.kind === "receipt" && command.purchase_id !== null
          ? await new ReadPurchaseReceivedItems(context).execute({ id: command.purchase_id })
          : [],
      isOrderConfirmed:
        command.kind === "issue" &&
        command.order_id !== null &&
        (await new IsOrderConfirmed(context).execute({ id: command.order_id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
