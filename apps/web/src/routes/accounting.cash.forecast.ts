import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"
import { isFeatureReadable } from "@/api/http/features/is-feature-readable"
import { ReadCashForecast } from "@open-base/core/accounting/cash/interface/queries/read-cash-forecast"
import { ReadOutstandingInvoices } from "@open-base/core/accounting/invoice/interface/queries/read-outstanding-invoices"
import { ReadUnpaidPaymentRequests } from "@open-base/core/accounting/payment-request/interface/queries/read-unpaid-payment-requests"

const querySchema = z.strictObject({
  until: z.iso.date(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default("JPY"),
})

// @authorization permission - 在籍と自社の口座の参照権限を検査し、請求と支払依頼は、それぞれを読む権限がある人にだけ数えて、読んだ記録の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("cash:read")
    const query = c.req.valid("query")
    const today = c.var.businessDateOf(actor.now.toISOString())
    if (query.until < today) {
      throw new HTTPException(400, { message: "cash_forecast_until_in_past" })
    }
    const context = withRevisionAccess(c, actor)
    const data = await new ReadCashForecast(context).execute({
      today,
      until: query.until,
      currency: query.currency,
      readReceivables: isFeatureReadable(c, actor, "invoice")
        ? (range) => new ReadOutstandingInvoices(context).execute(range)
        : null,
      readPayables: isFeatureReadable(c, actor, "payment-request")
        ? (range) => new ReadUnpaidPaymentRequests(context).execute(range)
        : null,
    })
    return c.json({ data })
  },
)
