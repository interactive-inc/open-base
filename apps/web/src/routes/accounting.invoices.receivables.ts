import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { InvoiceReceivableAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-receivable.adapter"

const querySchema = z.strictObject({
  counterparty_id: z.uuid().lowercase().optional(),
  overdue_on: z.iso.date().optional(),
  as_of: z.iso.date().optional(),
  recorded_through: z.iso.datetime({ precision: 3 }).optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と請求の参照権限を検査し、取り消していない請求書の残りを返し、返した版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("invoice:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const invoiceReceivableAdapter = new InvoiceReceivableAdapter(context)
    const data = await invoiceReceivableAdapter.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
