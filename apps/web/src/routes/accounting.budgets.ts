import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareBudgetActor } from "@/api/http/prepare-budget-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { budgetCommandSchema } from "@open-base/core/accounting/budget/domain/budget-command"
import { BUDGET_MONTH_PATTERN } from "@open-base/core/accounting/budget/domain/values/budget-month.value"
import { saveBudget } from "@open-base/core/accounting/budget/application/save-budget"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema.safeExtend({
  status: z.enum(["draft", "confirmed", "cancelled"]).optional(),
  scope: z.enum(["company", "organization"]).optional(),
  organization_id: z.uuid().lowercase().optional(),
  month: z.string().regex(BUDGET_MONTH_PATTERN).optional(),
})

// @authorization permission - 在籍と予算の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareBudgetActor(c, "budget:read")
    const query = c.req.valid("query")
    const data = await new BudgetRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍、予算の変更権限、仕訳の参照権限を検査し、確定は下書きを記録した人以外のSystemの承認を求め、明細の科目と組織の単位を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", budgetCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareBudgetActor(c, "budget:write")
    const result = await saveBudget(
      { budgets: new BudgetRepository(actor) },
      command,
      key.data,
      actor.budget,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
