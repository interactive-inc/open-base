import { requireSingleRevenueJournal } from "@/api/http/accounting/require-single-revenue-journal"
import { InvoiceReceivableAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-receivable.adapter"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { buildInvoiceBilling } from "@/api/http/accounting/build-invoice-billing"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { readInvoiceJournal } from "@/api/http/accounting/read-invoice-journal"
import { InvoiceIssuerAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-issuer.adapter"
import { InvoiceTaxAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-tax.adapter"
import { ReadInvoiceContract } from "@open-base/core/commerce/contract/interface/queries/read-invoice-contract"
import { ReadOrderAgreement } from "@open-base/core/commerce/order/interface/queries/read-order-agreement"
import { IsSubjectContact } from "@open-base/core/external/contact/interface/queries/is-subject-contact"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { ReadCounterpartySubject } from "@open-base/core/external/counterparty/interface/queries/read-counterparty-subject"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { invoiceInputSchema } from "@/api/http/accounting/invoice-input"
import { RecordInvoice } from "@open-base/core/accounting/invoice/application/record-invoice"
import { InvoiceRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice.repository"

const querySchema = catalogQuerySchema
  .safeExtend({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    counterparty_id: z.uuid().lowercase().optional(),
    status: z.enum(["draft", "issued", "voided", "discarded"]).optional(),
    kind: z.enum(["invoice", "return"]).optional(),
    number: z.string().trim().min(1).max(200).optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to)

const taxReport = z
  .strictObject({
    tax_groups: z.literal("1"),
    from: z.iso.date(),
    to: z.iso.date(),
    counterparty_id: z.uuid().lowercase().optional(),
    recorded_through: z.iso.datetime({ precision: 3 }).optional(),
  })
  .refine((query) => query.from <= query.to)

// @authorization permission - 在籍と請求の参照権限を検査し、交付の日、取引先、状態、種類、番号で絞り込み、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", z.union([taxReport, querySchema])),
  async (c) => {
    const actor = await c.var.requireEmployedActor("invoice:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    if ("tax_groups" in query) {
      const totals = await new InvoiceReceivableAdapter(context).taxGroups(query)
      if (totals instanceof ApplicationError) {
        throw toHttpException(totals)
      }
      return c.json({ ...query, tax_groups: totals })
    }
    const invoiceRepository = new InvoiceRepository(context)
    const data = await invoiceRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と請求の変更権限を検査し、交付と取消はSystemの本人以外の承認を求め、予定を結ぶときは参照、進めるときと戻すときは変更の権限も求め、送る相手の連絡先を指すときは連絡先の機能と参照権限を求めて取引先の主体の有効な連絡先の最新の版かを保存の前に確かめ、返還の上限と二重の請求をデータベースでも拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", invoiceInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const type = command.change.type
    const movesPlan = command.billing_plan && (type === "issued" || type === "voided")
    const actor = await c.var.requireEmployedActor(
      "invoice:write",
      "invoice:read",
      ...(movesPlan ? ["billing:write"] : []),
    )
    if (command.billing_plan && type !== "discarded") {
      requireReadableFeature(c, actor, {
        key: "billing",
        message: "billing_plan_reference_forbidden",
      })
    }
    if (type === "issued") {
      requireSingleRevenueJournal(c.env)
    }
    const journal = type === "issued" || type === "voided" ? readInvoiceJournal(c) : null
    if (type === "drafted" || type === "revised" || journal) {
      requireReadableFeature(c, actor, {
        key: "tax",
        message: "tax_reference_forbidden",
      })
    }
    const checking = type === "drafted" || type === "revised" || type === "issued"
    const contact = checking ? command.contact : null
    const basis = checking ? command.basis : null
    if (checking) {
      if (basis?.type === "order") {
        requireReadableFeature(c, actor, {
          key: "order",
          message: "order_reference_forbidden",
        })
      }
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
      if (contact) {
        requireReadableFeature(c, actor, {
          key: "contact",
          message: "contact_reference_forbidden",
        })
      }
      if (basis?.type === "contract") {
        requireReadableFeature(c, actor, {
          key: "contract",
          message: "contract_reference_forbidden",
        })
      }
    }
    const context = withRevisionAccess(
      c,
      command.billing_plan
        ? { ...actor, today: c.var.businessDateOf(actor.now.toISOString()) }
        : actor,
    )
    const customer = command.counterparty
    const order =
      basis?.type === "order"
        ? await new ReadOrderAgreement(context).execute({ id: basis.order_id })
        : null
    const subject = contact
      ? await new ReadCounterpartySubject(context).execute({ id: customer.id })
      : null
    const invoiceRepository = new InvoiceRepository(context)
    const recordInvoice = new RecordInvoice(context, {
      invoiceRepository,
      invoiceTaxAdapter: new InvoiceTaxAdapter(context),
      invoiceIssuerAdapter: new InvoiceIssuerAdapter(context),
    })
    const result = await recordInvoice.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      procedure: c.env.INVOICE_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: "application_number" in command.change ? command.change.application_number : null,
        procedure: c.env.INVOICE_APPROVAL_PROCEDURE,
      }),
      order: order?.agreement ?? null,
      isCounterpartyRecorded: subject !== null,
      isContactUsable:
        contact !== null &&
        subject !== null &&
        (await new IsSubjectContact(context).execute({ contact, subject, on: command.issued_on })),
      isCustomerActive:
        checking &&
        (await new IsPartyActive(context).execute({
          id: customer.id,
          role: "customer",
          date: command.issued_on,
        })),
      isCustomerCurrent:
        checking &&
        (await new IsCustomerVersionCurrent(context).execute({
          id: customer.id,
          revision: customer.revision,
          name: customer.name,
        })),
      contractProof:
        basis?.type === "contract"
          ? await new ReadInvoiceContract(context).execute({
              id: basis.contract_id,
              revision: basis.contract_revision,
              customerId: customer.id,
              from: basis.period.starts_on,
              to: basis.period.ends_on,
            })
          : null,
      billing: await buildInvoiceBilling(context, command, key.data),
      journal,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
