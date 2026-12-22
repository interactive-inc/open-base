import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteBudget } from "@open-base/core/accounting/budget/application/delete-budget"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"

const params = z.strictObject({ budget: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と予算の変更権限を検査し、一度も確定していない予算だけを読んだ最新の版で全ての版ごと消す。確定の版がある予算は断り、版を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("budget:write", "budget:read")
    const context = withRevisionAccess(c, actor)
    const { budget: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const budgetRepository = new BudgetRepository(context)
    const deleteBudget = new DeleteBudget(context, {
      budgetRepository,
    })
    const result = await deleteBudget.execute({
      id,
      expected_revision,
    })
    if (result === "budget_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
