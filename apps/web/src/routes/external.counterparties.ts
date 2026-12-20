import { saveCustomer } from "@open-base/core/external/counterparty/application/save-customer"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import {
  counterpartyFailure,
  prepareCounterpartyActor,
} from "@/api/http/prepare-counterparty-actor"
import { customerCommandSchema } from "@open-base/core/external/counterparty/domain/customer-command"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と顧客台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const repository = new CustomerRepository(
      await prepareCounterpartyActor(c, "counterparty:read"),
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
  zValidator("json", customerCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareCounterpartyActor(c, "counterparty:write")
    const result = await saveCustomer(
      { customers: new CustomerRepository(actor) },
      command,
      key.data,
      actor.subjects,
    )
    if (typeof result === "string") counterpartyFailure(result)
    return c.json(result)
  },
)
