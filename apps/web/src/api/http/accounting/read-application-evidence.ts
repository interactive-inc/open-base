import type { Context } from "hono"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ApplicationError, ForbiddenError } from "@open-base/core/lib/errors"
import { ReadExpenseEvidence } from "@open-base/core/accounting/expense/interface/queries/read-expense-evidence"
import { ReadPaymentRequestEvidence } from "@open-base/core/accounting/payment-request/interface/queries/read-payment-request-evidence"
import { toHttpException } from "@/lib/to-http-exception"

const revision = z.number().int().positive()
const expense = z.object({
  expense_record_id: z.uuid().lowercase(),
  expense_record_revision: revision,
})
const payment = z.object({
  payment_request_record_id: z.uuid().lowercase(),
  payment_request_record_revision: revision,
})

/** 申請本文の識別子は候補。業務の手続き、本文、判断者が一致するときだけ名前を載せる。 */
export async function readApplicationEvidence(
  c: Context<HonoEnv>,
  proposal: { number: number; version: number; procedureKey: string; procedureRevision: number },
  payload: unknown,
) {
  const procedure = `${proposal.procedureKey}@${proposal.procedureRevision}`
  if (
    procedure !== c.env.EXPENSE_APPROVAL_PROCEDURE &&
    procedure !== c.env.PAYMENT_REQUEST_APPROVAL_PROCEDURE
  ) {
    return null
  }
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const submission = { procedure, version: proposal.version, applicationNumber: proposal.number }
  try {
    const claim = expense.safeParse(payload)
    if (
      claim.success &&
      !disabled.includes("expense") &&
      procedure === c.env.EXPENSE_APPROVAL_PROCEDURE
    ) {
      const actor = await c.var.requireEmployedActor("expense:read")
      const result = await new ReadExpenseEvidence(withRevisionAccess(c, actor)).describe({
        ...submission,
        expenseId: claim.data.expense_record_id,
        revision: claim.data.expense_record_revision,
      })
      if (result instanceof Error) {
        throw result
      }
      return result
    }
    const request = payment.safeParse(payload)
    if (
      request.success &&
      !disabled.includes("payment-request") &&
      procedure === c.env.PAYMENT_REQUEST_APPROVAL_PROCEDURE
    ) {
      const actor = await c.var.requireEmployedActor(
        c.var.session?.hasPermission("payment_request:read")
          ? "payment_request:read"
          : "payment_request:request",
      )
      const result = await new ReadPaymentRequestEvidence(withRevisionAccess(c, actor)).describe({
        ...submission,
        paymentRequestId: request.data.payment_request_record_id,
        revision: request.data.payment_request_record_revision,
      })
      if (result instanceof Error) {
        throw result
      }
      return result
    }
    return null
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return null
    }
    if (error instanceof ApplicationError) {
      throw toHttpException(error)
    }
    throw error
  }
}
