import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { SystemAttachmentReadError } from "@/api/http/system/errors"
import { toAttachmentResponse } from "@/api/http/system/to-attachment-response"
import { ReadExpenseEvidence } from "@open-base/core/accounting/expense/interface/queries/read-expense-evidence"

const params = z.strictObject({
  expense: z.uuid().lowercase(),
  revision: z.coerce.number().int().min(1).max(2147483647),
  attachmentId: z.uuid().lowercase(),
})

const querySchema = z.strictObject({
  /** 判断する人として開くときの、申請の番号。 */
  application_number: z.coerce.number().int().positive().max(2147483647).optional(),
})

// @authorization permission - 在籍と経費の参照権限を検査し、監査か精算の権限が無ければ本人の経費と、自分が判断する申請の版に限り、版が指す証憑だけを、取り出しを監査に残してから返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("expense:read")
    const context = withRevisionAccess(c, actor)
    const readExpenseEvidence = new ReadExpenseEvidence(context)
    const read = await readExpenseEvidence.execute({
      expenseId: c.req.valid("param").expense,
      revision: c.req.valid("param").revision,
      attachmentId: c.req.valid("param").attachmentId,
      readsEveryExpense:
        actor.permissionKeys.has("expense:settle") || actor.permissionKeys.has("expense:audit"),
      applicationNumber: c.req.valid("query").application_number,
      procedure: c.env.EXPENSE_APPROVAL_PROCEDURE,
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
