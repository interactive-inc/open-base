import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareExpenseActor } from "@/api/http/prepare-expense-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { expenseCommandSchema } from "@open-base/core/accounting/expense/domain/expense-command"
import { saveExpense } from "@open-base/core/accounting/expense/application/save-expense"
import { ExpenseRepository } from "@open-base/core/accounting/expense/infrastructure/repositories/expense.repository"

const factory = createFactory<HonoEnv>()

const minor = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional()
const querySchema = catalogQuerySchema
  .safeExtend({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    min_minor: minor,
    max_minor: minor,
    counterparty_id: z.uuid().optional(),
    employee_id: z.string().min(1).max(100).optional(),
    status: z.enum(["draft", "approved", "reimbursed", "voided", "discarded"]).optional(),
    scan_input_over: z.coerce.number().int().min(0).max(3650).optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to)
  .refine(
    (query) =>
      query.min_minor === undefined ||
      query.max_minor === undefined ||
      query.min_minor <= query.max_minor,
  )

// @authorization permission - 在籍と経費の参照権限を検査し、監査か精算の権限が無ければ本人の経費に限り、支払った日、金額、取引先で絞り込み、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareExpenseActor(c, "expense:read")
    const query = c.req.valid("query")
    const data = await new ExpenseRepository(actor).list(query, actor.owner)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と経費の変更権限を検査し、下書きと訂正は本人に限り、承認と取消はSystemの本人以外の承認を求め、払い戻しの記録と取消は精算の権限を持つ本人以外に限り、同じ証憑の二重の申請をデータベースでも拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", expenseCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const settling = command.change.type === "reimbursed" || command.change.type === "voided"
    const actor = await prepareExpenseActor(c, settling ? "expense:settle" : "expense:write")
    const store = { expenses: new ExpenseRepository(actor) }
    const result = await saveExpense(store, command, key.data, actor.expense)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
