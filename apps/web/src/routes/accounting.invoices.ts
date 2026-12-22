import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { InvoiceIntegration } from "@/api/http/accounting/invoice-integration"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { invoiceInputSchema } from "@/api/http/accounting/invoice-input"
import { RecordInvoice } from "@open-base/core/accounting/invoice/application/record-invoice"
import { InvoiceRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice.repository"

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
    const actor = await c.var.requireEmployedActor("invoice:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const invoiceRepository = new InvoiceRepository(context)
    const data = await invoiceRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と請求の変更権限を検査し、交付と取消はSystemの本人以外の承認を求め、送る相手の連絡先を指すときは連絡先の機能と参照権限を求めて取引先の主体の有効な連絡先の最新の版かを同じバッチで確かめ、返還の上限と二重の請求をデータベースでも拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", invoiceInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("invoice:write", "invoice:read")
    const integration = new InvoiceIntegration(c, actor)
    const context = withRevisionAccess(c, actor)
    const invoiceRepository = new InvoiceRepository(context)
    const recordInvoice = new RecordInvoice(context, {
      invoiceRepository,
      accountId: integration.accountId,
      authorize: integration.authorize,
      draft: integration.draft,
      order: integration.order,
      references: integration.references,
      effects: integration.effects,
    })
    const result = await recordInvoice.execute({
      ...command,
      key: key.data,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
