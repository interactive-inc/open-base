import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordCustomer } from "@open-base/core/external/counterparty/application/record-customer"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { CounterpartyReferences } from "@/api/http/external/counterparty-references"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と顧客台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const repository = new CustomerRepository(
      withRevisionAccess(c, await c.var.requireEmployedActor("counterparty:read")),
    )
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と顧客台帳の変更権限を検査し、最初の版では主体の組織か人物の機能と参照権限を検査して、主体が記録され別の取引先が指していないことを同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", CustomerChangeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("counterparty:write")
    const references = new CounterpartyReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const customersRepository = new CustomerRepository(context)
    const recordCustomer = new RecordCustomer(context, {
      customersRepository,
      ...references.subjects,
    })
    const result = await recordCustomer.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
