import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { CounterpartyReferences } from "@/api/http/external/counterparty-references"
import { DeleteCustomer } from "@open-base/core/external/counterparty/application/delete-customer"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"

const params = z.strictObject({ counterparty: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と顧客台帳の変更権限を検査し、読んだ最新の版で取引先を全ての版ごと消す。商談、見積、受注、契約、購買、請求書、入金、経費、仕訳、消費税の登録、案件、ライセンス、問い合わせ、追加の項目からの参照が残れば断り、版と参照を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("counterparty:write")
    const references = new CounterpartyReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const customersRepository = new CustomerRepository(context)
    const deleteCustomer = new DeleteCustomer(context, {
      customersRepository,
      ...references.deletion,
    })
    const result = await deleteCustomer.execute({
      id: c.req.valid("param").counterparty,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
