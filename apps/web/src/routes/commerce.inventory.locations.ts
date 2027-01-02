import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import { inventoryLocationInputSchema } from "@/api/http/commerce/inventory-location-input"
import { RecordInventoryLocation } from "@open-base/core/inventory/inventory/application/record-inventory-location"
import { InventoryLocationRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-location.repository"

// @authorization permission - 在籍と在庫の参照権限を検査し、置き場の版を返す前に読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inventory:read")
    const context = withRevisionAccess(c, actor)
    const inventoryLocationRepository = new InventoryLocationRepository(context)
    const query = c.req.valid("query")
    const data = await inventoryLocationRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と在庫の台帳の変更権限を検査し、閉鎖する置き場に在庫が残っていないことを確かめて版を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", inventoryLocationInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("inventory:write", "inventory:read")
    const context = withRevisionAccess(c, actor)
    const inventoryLocationRepository = new InventoryLocationRepository(context)
    const recordInventoryLocation = new RecordInventoryLocation(context, {
      inventoryLocationRepository,
      inventoryEntryAdapter: new InventoryEntryAdapter(context),
    })
    const result = await recordInventoryLocation.execute({
      ...command,
      key: key.data,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
