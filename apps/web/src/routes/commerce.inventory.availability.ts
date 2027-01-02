import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ReadInventoryAvailability } from "@open-base/core/inventory/inventory/interface/queries/read-inventory-availability"

const querySchema = z.strictObject({
  item_id: z.uuid().lowercase().optional(),
  location_id: z.uuid().lowercase().optional(),
  lot_number: z.string().trim().min(1).max(100).optional(),
  serial_number: z.string().trim().min(1).max(100).optional(),
  offset: z.coerce.number().int().nonnegative().default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と在庫の参照権限を確かめ、品目の識別子と版を監査に残し、引当できる数を返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inventory:read")
    const context = withRevisionAccess(c, actor)
    const today = c.var.businessDateOf(actor.now.toISOString())
    const query = c.req.valid("query")
    const data = await new ReadInventoryAvailability(context).execute({ ...query, today })
    return c.json({
      today,
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
