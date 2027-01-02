import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { cashAccountInputSchema } from "@/api/http/accounting/cash-account-input"
import { RecordCashAccount } from "@open-base/core/accounting/cash/application/record-cash-account"
import { CashAccountRepository } from "@open-base/core/accounting/cash/infrastructure/repositories/cash-account.repository"

const querySchema = catalogQuerySchema.safeExtend({
  status: z.enum(["active", "closed"]).optional(),
})

// @authorization permission - 在籍と自社の口座の参照権限を検査し、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("cash:read")
    const query = c.req.valid("query")
    const cashAccountRepository = new CashAccountRepository(withRevisionAccess(c, actor))
    const data = await cashAccountRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と、自社の口座の変更と参照の権限を検査し、番号は下4桁だけを受け取る
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", cashAccountInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("cash:write", "cash:read")
    const context = withRevisionAccess(c, actor)
    const cashAccountRepository = new CashAccountRepository(context)
    const recordCashAccount = new RecordCashAccount(context, {
      cashAccountRepository,
    })
    const result = await recordCashAccount.execute({
      ...command,
      key: key.data,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
