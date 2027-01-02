import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteInventoryItem } from "@open-base/core/inventory/inventory/application/delete-inventory-item"
import { IsInventoryItemReferencedByPurchases } from "@open-base/core/procurement/purchase/interface/queries/is-inventory-item-referenced-by-purchases"
import { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"

const params = z.strictObject({ item: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と在庫の台帳の変更権限を検査し、品目を読んだ最新の版で全ての版ごと消す。購買の明細が指す品目は断り、入出庫か棚卸が指す品目はtriggerが断り、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inventory:write", "inventory:read")
    const context = withRevisionAccess(c, actor)
    const inventoryItemRepository = new InventoryItemRepository(context)
    const { item: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const deleteInventoryItem = new DeleteInventoryItem(context, {
      inventoryItemRepository,
    })
    const result = await deleteInventoryItem.execute({
      id,
      expected_revision,
      isReferenced: await new IsInventoryItemReferencedByPurchases(context).execute({ itemId: id }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
