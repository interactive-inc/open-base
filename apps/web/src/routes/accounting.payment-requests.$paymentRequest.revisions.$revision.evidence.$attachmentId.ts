import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { SystemAttachmentReadError } from "@/api/http/system/errors"
import { toAttachmentResponse } from "@/api/http/system/to-attachment-response"
import { ReadPaymentRequestEvidence } from "@open-base/core/procurement/payment-request/interface/queries/read-payment-request-evidence"

const params = z.strictObject({
  paymentRequest: z.uuid().lowercase(),
  revision: z.coerce.number().int().min(1).max(2147483647),
  attachmentId: z.uuid().lowercase(),
})

const querySchema = z.strictObject({
  /** 判断する人として開くときの、申請の番号。 */
  application_number: z.coerce.number().int().positive().max(2147483647).optional(),
})

// @authorization permission - 在籍と、支払依頼の参照権限か依頼の権限を検査し、参照権限の無い人には自分の依頼と、自分が判断する申請の版に限り、版が指す証憑だけを、取り出しを監査に残してから返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const canReadAll = c.var.session?.hasPermission("payment_request:read") === true
    const actor = await c.var.requireEmployedActor(
      canReadAll ? "payment_request:read" : "payment_request:request",
    )
    const context = withRevisionAccess(c, actor)
    const readPaymentRequestEvidence = new ReadPaymentRequestEvidence(context)
    const read = await readPaymentRequestEvidence.execute({
      paymentRequestId: c.req.valid("param").paymentRequest,
      revision: c.req.valid("param").revision,
      attachmentId: c.req.valid("param").attachmentId,
      canReadAll,
      applicationNumber: c.req.valid("query").application_number,
      procedure: c.env.PAYMENT_REQUEST_APPROVAL_PROCEDURE,
      storage: c,
      range: c.req.header("range"),
    })
    if (read instanceof ApplicationError) {
      throw toHttpException(read)
    }
    if (read instanceof Error) {
      throw new SystemAttachmentReadError(read)
    }
    return toAttachmentResponse(c, read)
  },
)
