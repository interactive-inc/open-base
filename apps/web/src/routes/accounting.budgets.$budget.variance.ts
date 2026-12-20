import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareBudgetActor } from "@/api/http/prepare-budget-actor"
import { readBudgetVariance } from "@open-base/core/accounting/budget/application/read-budget-variance"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ budget: z.uuid().lowercase() })
const querySchema = z.strictObject({
  revision: z.coerce.number().int().min(1).max(2147483647).optional(),
})

// @authorization permission - 在籍、予算の参照権限、仕訳の参照権限を検査し、確定した会社全体の予算と締めた月の計上した仕訳の実績との差を返し、読んだ予算と科目の版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareBudgetActor(c, "budget:read")
    const { budget: id } = c.req.valid("param")
    const result = await readBudgetVariance(
      { budgets: new BudgetRepository(actor) },
      id,
      c.req.valid("query").revision,
      actor.variance,
    )
    if (typeof result === "string")
      throw new HTTPException(result === "budget_unavailable" ? 404 : 409, { message: result })
    await actor.disclose("budget", [{ id, revision: result.budget.revision }])
    return c.json(result)
  },
)
