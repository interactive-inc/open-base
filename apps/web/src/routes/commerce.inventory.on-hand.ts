import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { inventoryOnHandQuerySchema } from "@/api/http/commerce/inventory-on-hand-query"
import { ReadInventoryOnHand } from "@open-base/core/inventory/inventory/interface/queries/read-inventory-on-hand"

// @authorization permission - 在籍と在庫の参照権限を検査し、指した日の終わりの在庫の数を返す前に品目の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", inventoryOnHandQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inventory:read")
    const context = withRevisionAccess(c, actor)
    const readInventoryOnHand = new ReadInventoryOnHand(context)
    const result = await readInventoryOnHand.execute(c.req.valid("query"))
    return c.json(result)
  },
)
