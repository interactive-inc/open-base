import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareInvoiceActor } from "@/api/http/prepare-invoice-actor"
import { InvoiceReceivableAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-receivable.adapter"

const factory = createFactory<HonoEnv>()

const querySchema = z.strictObject({
  counterparty_id: z.uuid().optional(),
  overdue_on: z.iso.date().optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と請求の参照権限を検査し、取り消していない請求書の残りを返し、返した版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareInvoiceActor(c, "invoice:read")
    const query = c.req.valid("query")
    const data = await new InvoiceReceivableAdapter(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
