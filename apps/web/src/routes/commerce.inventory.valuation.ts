import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { inventoryValuationQuerySchema } from "@/api/http/commerce/inventory-valuation-query"
import { ReadInventoryValuation } from "@open-base/core/inventory/inventory/interface/queries/read-inventory-valuation"

// @authorization permission - 在籍と在庫の参照権限を検査し、品目の評価額を返す前に品目の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", inventoryValuationQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inventory:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const readInventoryValuation = new ReadInventoryValuation(context)
    const result = await readInventoryValuation.execute({
      item_id: query.item_id,
      as_of: query.as_of,
      period_starts_on: query.period_starts_on ?? null,
      opening_amount_yen: query.opening_amount_yen ?? null,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
