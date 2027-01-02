import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { cashBalanceInputSchema } from "@/api/http/accounting/cash-balance-input"
import { RecordCashBalance } from "@open-base/core/accounting/cash/application/record-cash-balance"
import { CashAccountRepository } from "@open-base/core/accounting/cash/infrastructure/repositories/cash-account.repository"
import { CashBalanceRepository } from "@open-base/core/accounting/cash/infrastructure/repositories/cash-balance.repository"

const querySchema = catalogQuerySchema
  .safeExtend({
    account_id: z.uuid().lowercase().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    status: z.enum(["recorded", "voided"]).optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to)

// @authorization permission - 在籍と自社の口座の参照権限を検査し、読んだ残高の識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("cash:read")
    const query = c.req.valid("query")
    const cashBalanceRepository = new CashBalanceRepository(withRevisionAccess(c, actor))
    const data = await cashBalanceRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と、自社の口座の変更と参照の権限を検査し、使用中の口座に、今日までに確かめた残高だけを受け取る
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", cashBalanceInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("cash:write", "cash:read")
    const context = withRevisionAccess(c, actor)
    const cashAccountRepository = new CashAccountRepository(context)
    const cashBalanceRepository = new CashBalanceRepository(context)
    const recordCashBalance = new RecordCashBalance(context, {
      cashAccountRepository,
      cashBalanceRepository,
    })
    const result = await recordCashBalance.execute({
      ...command,
      key: key.data,
      today: c.var.businessDateOf(actor.now.toISOString()),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
