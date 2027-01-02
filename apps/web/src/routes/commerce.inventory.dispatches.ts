import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { inventoryDispatchInputSchema } from "@/api/http/commerce/inventory-dispatch-input"
import { factory } from "@/api/http/factory"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ReadOrderAgreement } from "@open-base/core/sales/order/interface/queries/read-order-agreement"
import { ReadInventoryOrderLines } from "@open-base/core/inventory/inventory/interface/queries/read-inventory-order-lines"
import { IsOrderConfirmed } from "@open-base/core/sales/order/interface/queries/is-order-confirmed"
import { RecordInventoryDispatch } from "@open-base/core/inventory/inventory/application/record-inventory-dispatch"
import { InventoryAvailabilityAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-availability.adapter"
import { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryDispatchRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-dispatch.repository"
import { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"
import { InventoryLocationRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-location.repository"
import { InventoryStocktakeRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-stocktake.repository"

const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    item_id: z.uuid().lowercase().optional(),
    location_id: z.uuid().lowercase().optional(),
    order_id: z.uuid().lowercase().optional(),
    include_order_lines: z.enum(["true", "false"]).optional(),
    status: z.enum(["reserved", "instructed", "released", "shipped"]).optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().nonnegative().default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || !!query.id)
  .refine((query) => query.include_order_lines !== "true" || !!query.order_id)

// @authorization permission - 在籍と在庫の参照権限、残数を読むときは受注の参照も確かめ、引当から出荷までの版を監査に残して返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inventory:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const inventoryDispatchRepository = new InventoryDispatchRepository(context)
    let orderLines
    if (query.include_order_lines === "true" && query.order_id) {
      requireReadableFeature(c, actor, { key: "order", message: "order_reference_forbidden" })
      const order = await new ReadOrderAgreement(context).execute({ id: query.order_id })
      if (!order) {
        throw new HTTPException(409, { message: "inventory_order_unavailable" })
      }
      try {
        orderLines = await new ReadInventoryOrderLines(context).execute({
          order_id: query.order_id,
          lines: order.agreement.lines,
          guard: order.guard,
        })
      } catch (error) {
        if (error instanceof Error && error.message.includes("malformed JSON")) {
          throw new HTTPException(409, { message: "inventory_order_unavailable", cause: error })
        }
        throw error
      }
    }
    const data = await inventoryDispatchRepository.list(query)
    return c.json({
      ...(orderLines ? { order_lines: orderLines } : {}),
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と在庫の参照・入出庫権限を確かめ、受注を指すときは解除を除き受注の参照権限と状態も確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", inventoryDispatchInputSchema),
  async (c) => {
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("inventory:movement", "inventory:read")
    const command = c.req.valid("json")
    const context = withRevisionAccess(c, actor)
    if (command.order_id && command.status !== "released") {
      requireReadableFeature(c, actor, { key: "order", message: "order_reference_forbidden" })
    }
    const inventoryDispatchRepository = new InventoryDispatchRepository(context)
    const inventoryItemRepository = new InventoryItemRepository(context)
    const inventoryLocationRepository = new InventoryLocationRepository(context)
    const inventoryStocktakeRepository = new InventoryStocktakeRepository(context)
    const dispatch = new RecordInventoryDispatch(context, {
      inventoryDispatchRepository,
      inventoryAvailabilityAdapter: new InventoryAvailabilityAdapter(context),
      inventoryEntryAdapter: new InventoryEntryAdapter(context),
      inventoryItemRepository,
      inventoryLocationRepository,
      inventoryStocktakeRepository,
    })
    const result = await dispatch.execute({
      ...command,
      key: key.data,
      today: c.var.businessDateOf(actor.now.toISOString()),
      isOrderConfirmed:
        command.order_id !== null &&
        command.status !== "released" &&
        (await new IsOrderConfirmed(context).execute({ id: command.order_id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
