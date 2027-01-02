import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { cashMovementInputSchema } from "@/api/http/accounting/cash-movement-input"
import { RecordCashMovement } from "@open-base/core/accounting/cash/application/record-cash-movement"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { ReadApprovedPaymentRequest } from "@open-base/core/accounting/payment-request/interface/queries/read-approved-payment-request"
import { CashAccountRepository } from "@open-base/core/accounting/cash/infrastructure/repositories/cash-account.repository"
import { CashMovementRepository } from "@open-base/core/accounting/cash/infrastructure/repositories/cash-movement.repository"

const querySchema = catalogQuerySchema
  .safeExtend({
    account_id: z.uuid().lowercase().optional(),
    payment_request_id: z.uuid().lowercase().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    status: z.enum(["recorded", "voided"]).optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to)

// @authorization permission - 在籍と自社の口座の参照権限を検査し、読んだ入出金の識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("cash:read")
    const query = c.req.valid("query")
    const cashMovementRepository = new CashMovementRepository(withRevisionAccess(c, actor))
    const data = await cashMovementRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と、自社の口座の変更と参照の権限を検査し、支払依頼を指すときは、全ての支払依頼を読む権限も検査して、承認した額に収まることを確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", cashMovementInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("cash:write", "cash:read")
    // 取り消しでは支払依頼を確かめないので、読む権限を失った後でも誤りを消せる。
    const paymentRequestId = command.status === "recorded" ? command.payment_request_id : null
    if (paymentRequestId !== null) {
      requireReadableFeature(c, actor, {
        key: "payment-request",
        message: "payment_request_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const cashAccountRepository = new CashAccountRepository(context)
    const cashMovementRepository = new CashMovementRepository(context)
    const recordCashMovement = new RecordCashMovement(context, {
      cashAccountRepository,
      cashMovementRepository,
    })
    const result = await recordCashMovement.execute({
      ...command,
      key: key.data,
      today: c.var.businessDateOf(actor.now.toISOString()),
      approvedPaymentRequest:
        paymentRequestId === null
          ? null
          : await new ReadApprovedPaymentRequest(context).execute({ paymentRequestId }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
