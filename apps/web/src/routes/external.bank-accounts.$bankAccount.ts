import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsBankAccountReferencedByPaymentRequests } from "@open-base/core/accounting/payment-request/interface/queries/is-bank-account-referenced-by-payment-requests"
import { DeleteBankAccount } from "@open-base/core/external/bank-account/application/delete-bank-account"
import { BankAccountRepository } from "@open-base/core/external/bank-account/infrastructure/repositories/bank-account.repository"

const params = z.strictObject({ bankAccount: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と口座の変更権限と参照権限を検査し、読んだ最新の版で口座を全ての版ごと消す。支払依頼からの参照が残れば断り、版を削除と同じバッチで照合して、番号と名義を入れずに消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("bank_account:write", "bank_account:read")
    const context = withRevisionAccess(c, actor)
    const bankAccountRepository = new BankAccountRepository(context)
    const deleteBankAccount = new DeleteBankAccount(context, { bankAccountRepository })
    const { bankAccount } = c.req.valid("param")
    const result = await deleteBankAccount.execute({
      id: bankAccount,
      ...c.req.valid("query"),
      isReferenced: await new IsBankAccountReferencedByPaymentRequests(context).execute({
        bankAccountId: bankAccount,
      }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
