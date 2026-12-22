import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { BudgetIntegration } from "@/api/http/accounting/budget-integration"
import { ReadBudgetVariance } from "@open-base/core/accounting/budget/interface/queries/read-budget-variance"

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
    const actor = await c.var.requireEmployedActor("budget:read")
    const integration = new BudgetIntegration(c, actor)
    const context = withRevisionAccess(c, actor)
    const { budget: id } = c.req.valid("param")
    const readBudgetVariance = new ReadBudgetVariance(context, integration.readActuals)
    const result = await readBudgetVariance.execute({
      id,
      asOf: integration.asOf,
      revision: c.req.valid("query").revision,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    await actor.disclose("budget", [{ id, revision: result.budget.revision }])
    return c.json(result)
  },
)
