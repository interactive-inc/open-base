import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { isFeatureReadable } from "@/api/http/features/is-feature-readable"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { paymentRequestInputSchema } from "@/api/http/accounting/payment-request-input"
import { RecordPaymentRequest } from "@open-base/core/accounting/payment-request/application/record-payment-request"
import { PaymentRequestRepository } from "@open-base/core/accounting/payment-request/infrastructure/repositories/payment-request.repository"
import { ArePurchasesPayable } from "@open-base/core/commerce/purchase/interface/queries/are-purchases-payable"
import { IsBankAccountPayable } from "@open-base/core/external/bank-account/interface/queries/is-bank-account-payable"
import { ReadBankAccountVersions } from "@open-base/core/external/bank-account/interface/queries/read-bank-account-versions"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"

const minor = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional()

const querySchema = catalogQuerySchema
  .safeExtend({
    counterparty_id: z.uuid().lowercase().optional(),
    purchase_id: z.uuid().lowercase().optional(),
    status: z.enum(["draft", "approved", "voided", "discarded"]).optional(),
    due_scope: z.literal("any").optional(),
    reconcile: z.literal("purchases").optional(),
    due_from: z.iso.date().optional(),
    due_by: z.iso.date().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    min_minor: minor,
    max_minor: minor,
  })
  .refine((query) => !query.history || !query.reconcile)
  .refine((query) => !query.due_from || !query.due_by || query.due_from <= query.due_by)
  .refine((query) => !query.from || !query.to || query.from <= query.to)
  .refine(
    (query) =>
      query.min_minor === undefined ||
      query.max_minor === undefined ||
      query.min_minor <= query.max_minor,
  )

// @authorization permission - 在籍と、支払依頼の参照権限か依頼の権限を検査し、参照権限の無い人には自分の依頼だけを返す。口座を指した依頼の承認の本文は、口座も読める人だけに付け、購買との照合には購買の参照権限も求め、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const canReadAll = c.var.session?.hasPermission("payment_request:read") === true
    const actor = await c.var.requireEmployedActor(
      canReadAll ? "payment_request:read" : "payment_request:request",
    )
    const query = c.req.valid("query")
    if (query.reconcile === "purchases") {
      requireReadableFeature(c, actor, { key: "purchase", message: "purchase_reference_forbidden" })
    }
    const paymentRequestRepository = new PaymentRequestRepository(
      withRevisionAccess(c, {
        ...actor,
        today: c.var.businessDateOf(actor.now.toISOString()),
      }),
    )
    const data = await paymentRequestRepository.list(
      { ...query, requested_by: canReadAll ? undefined : actor.accountId },
      isFeatureReadable(c, actor, "bank-account"),
      isFeatureReadable(c, actor, "purchase"),
    )
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と依頼の権限を検査し、下書きが取引先、口座、購買を指すときはそれぞれの機能と参照権限を検査する。参照権限の無い人にはほかの人の依頼を無いものとして断り、ほかの人の依頼の承認と取り消しの記録と取り下げには変更権限を求める。承認と取り消しはSystemの、申請した人以外の承認を求める
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", paymentRequestInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("payment_request:request")
    // 承認の後の版は指す記録を変えないので、読む権限は下書きだけに求める。
    const isDraft = command.status === "draft"
    const counterparty = command.payee.counterparty
    if (isDraft && counterparty) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    if (isDraft && command.bank_account) {
      requireReadableFeature(c, actor, {
        key: "bank-account",
        message: "bank_account_reference_forbidden",
      })
    }
    if (isDraft && command.purchase_ids.length > 0) {
      requireReadableFeature(c, actor, {
        key: "purchase",
        message: "purchase_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const paymentRequestRepository = new PaymentRequestRepository(context)
    const recordPaymentRequest = new RecordPaymentRequest(context, { paymentRequestRepository })
    const result = await recordPaymentRequest.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      canReadAll: actor.permissionKeys.has("payment_request:read"),
      canHandleAll: actor.permissionKeys.has("payment_request:write"),
      today: c.var.businessDateOf(actor.now.toISOString()),
      procedure: c.env.PAYMENT_REQUEST_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: command.application_number,
        procedure: c.env.PAYMENT_REQUEST_APPROVAL_PROCEDURE,
      }),
      // 承認と照らすために読む。記録した人には見せない。
      bankAccounts:
        command.application_number !== null && command.bank_account
          ? await new ReadBankAccountVersions(context).execute({
              versions: [command.bank_account],
              isShown: false,
            })
          : [],
      isPayeeCurrent:
        counterparty === null ||
        (await new IsCustomerVersionCurrent(context).execute({
          ...counterparty,
          name: command.payee.name,
        })),
      isBankAccountPayable:
        counterparty === null ||
        command.bank_account === null ||
        (await new IsBankAccountPayable(context).execute({
          ...command.bank_account,
          counterpartyId: counterparty.id,
        })),
      arePurchasesPayable:
        counterparty === null ||
        command.purchase_ids.length === 0 ||
        (await new ArePurchasesPayable(context).execute({
          ids: command.purchase_ids,
          counterpartyId: counterparty.id,
        })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
