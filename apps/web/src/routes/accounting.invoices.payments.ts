import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareInvoiceActor } from "@/api/http/prepare-invoice-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { invoicePaymentCommandSchema } from "@open-base/core/accounting/invoice/domain/payment-command"
import { saveInvoicePayment } from "@open-base/core/accounting/invoice/application/save-invoice-payment"
import { InvoicePaymentRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice-payment.repository"
import { InvoiceReceivableAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-receivable.adapter"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema
  .safeExtend({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    counterparty_id: z.uuid().optional(),
    invoice_id: z.uuid().optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to)

// @authorization permission - 在籍と請求の参照権限を検査し、受け取った日、取引先、消し込んだ請求書で絞り込み、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareInvoiceActor(c, "invoice:read")
    const query = c.req.valid("query")
    const data = await new InvoicePaymentRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と入金の記録の権限を検査し、請求書の残りを超える消し込みと同時の消し込みの競合をデータベースでも拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", invoicePaymentCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareInvoiceActor(c, "invoice:payment")
    const store = {
      payments: new InvoicePaymentRepository(actor),
      receivables: new InvoiceReceivableAdapter(actor),
    }
    const result = await saveInvoicePayment(store, command, key.data, actor.payment)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
