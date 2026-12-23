import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteInventoryLocation } from "@open-base/core/commerce/inventory/application/delete-inventory-location"
import { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"

const params = z.strictObject({ location: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と在庫の台帳の変更権限を検査し、置き場を読んだ最新の版で全ての版ごと消す。入出庫か棚卸が指す置き場はtriggerが断り、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inventory:write", "inventory:read")
    const context = withRevisionAccess(c, actor)
    const inventoryLocationRepository = new InventoryLocationRepository(context)
    const { location: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const deleteInventoryLocation = new DeleteInventoryLocation(context, {
      inventoryLocationRepository,
    })
    const result = await deleteInventoryLocation.execute({
      id,
      expected_revision,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
