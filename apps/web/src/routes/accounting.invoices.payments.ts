import { readRequestSubmission } from "@/api/http/read-request-submission"
import { PaymentChangeValue } from "@open-base/core/billing/invoice/domain/values/payment-change.value"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { readInvoiceJournal } from "@/api/http/accounting/read-invoice-journal"
import { IsCustomerVersionCurrent } from "@open-base/core/party/counterparty/interface/queries/is-customer-version-current"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { invoicePaymentInputSchema } from "@/api/http/accounting/invoice-payment-input"
import { RecordInvoicePayment } from "@open-base/core/billing/invoice/application/record-invoice-payment"
import { InvoicePaymentRepository } from "@open-base/core/billing/invoice/infrastructure/repositories/invoice-payment.repository"
import { InvoiceReceivableAdapter } from "@open-base/core/billing/invoice/infrastructure/adapters/invoice-receivable.adapter"

const querySchema = catalogQuerySchema
  .safeExtend({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    counterparty_id: z.uuid().lowercase().optional(),
    invoice_id: z.uuid().lowercase().optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to)

// @authorization permission - 在籍と請求の参照権限を検査し、受け取った日、取引先、消し込んだ請求書で絞り込み、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("invoice:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const invoicePaymentRepository = new InvoicePaymentRepository(context)
    const data = await invoicePaymentRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と入金の記録の権限を検査し、請求書の残りを超える消し込みと同時の消し込みの競合をデータベースでも拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator(
    "json",
    z.union([invoicePaymentInputSchema, z.strictObject({ preview: invoicePaymentInputSchema })]),
  ),
  async (c) => {
    const command = c.req.valid("json")
    const actor = await c.var.requireEmployedActor("invoice:payment", "invoice:read")
    if ("preview" in command) {
      return c.json({ approval_payload: new PaymentChangeValue(command.preview).approvalPayload })
    }
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const recording = command.change.type === "recorded"
    if (recording) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, {
      ...actor,
      today: c.var.businessDateOf(actor.now.toISOString()),
    })
    const invoicePaymentRepository = new InvoicePaymentRepository(context)
    const invoiceReceivableAdapter = new InvoiceReceivableAdapter(context)
    const recordInvoicePayment = new RecordInvoicePayment(context, {
      invoicePaymentRepository,
      invoiceReceivableAdapter,
    })
    const result = await recordInvoicePayment.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      procedure: c.env.INVOICE_PAYMENT_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: command.approval?.application_number ?? null,
        procedure: c.env.INVOICE_PAYMENT_APPROVAL_PROCEDURE,
      }),
      isPayerCurrent:
        recording &&
        (await new IsCustomerVersionCurrent(context).execute({
          id: command.counterparty.id,
          revision: command.counterparty.revision,
          name: command.counterparty.name,
        })),
      journal: command.change.type !== "reallocated" ? readInvoiceJournal(c) : null,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
