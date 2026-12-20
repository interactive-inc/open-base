import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareInvoiceActor } from "@/api/http/prepare-invoice-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { invoiceCommandSchema } from "@open-base/core/accounting/invoice/domain/invoice-command"
import { saveInvoice } from "@open-base/core/accounting/invoice/application/save-invoice"
import { InvoiceRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema
  .safeExtend({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    counterparty_id: z.uuid().optional(),
    status: z.enum(["draft", "issued", "voided", "discarded"]).optional(),
    kind: z.enum(["invoice", "return"]).optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to)

// @authorization permission - 在籍と請求の参照権限を検査し、交付の日、取引先、状態、種類で絞り込み、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareInvoiceActor(c, "invoice:read")
    const query = c.req.valid("query")
    const data = await new InvoiceRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と請求の変更権限を検査し、交付と取消はSystemの本人以外の承認を求め、送る相手の連絡先を指すときは連絡先の機能と参照権限を求めて取引先の主体の有効な連絡先の最新の版かを同じバッチで確かめ、返還の上限と二重の請求をデータベースでも拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", invoiceCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareInvoiceActor(c, "invoice:write")
    const store = { invoices: new InvoiceRepository(actor) }
    const result = await saveInvoice(store, command, key.data, actor.invoice)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
