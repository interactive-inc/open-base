import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { reviewContext, reviewResult, cycleParams } from "@/lib/review/http/review-runtime"
import { OpenSystemProcedures } from "@open-base/core/system/workflow/interface/operations/open-system-procedures"
import { procedureKeySchema } from "@open-base/core/system/workflow/lib/cases/procedure-key"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"

// @authorization permission - 現在の閲覧権限と在籍を確認し、固定した承認規程を開示する
export const GET = factory.createHandlers(zValidator("param", cycleParams), async (c) => {
  const context = reviewContext(c),
    { cycle: id } = c.req.valid("param")
  const result = await reviewResult(async () => {
    const reviewAccessAdapter = new ReviewAccessAdapter(c)
    const access = await reviewAccessAdapter.prepare(context, "review:read")
    const reviewCycleRepository = new ReviewCycleRepository(c)
    const cycle = await reviewCycleRepository.find(id)
    if (cycle === null) throw new HTTPException(404, { message: "cycle_not_found" })
    const repository = new OpenSystemProcedures(c).withGuards({})
    const definitions = await Promise.all(
      [cycle.goalsProcedureKey, cycle.evaluationProcedureKey].map((key) =>
        repository.find(procedureKeySchema.parse(key)),
      ),
    )
    const workflows = definitions.map((definition) => {
      if (definition === null || definition instanceof Error || definition.revision !== 1)
        throw new HTTPException(503, { message: "review_procedure_unavailable" })
      const policy = CompanyProcedureDecisionValue.parse(JSON.parse(definition.decisionPolicyJson))
      if (policy instanceof Error)
        throw new HTTPException(503, { message: "approval_policy_unavailable" })
      return { revision: definition.revision, workflow: policy.workflow }
    })
    await context.env.DB.batch(access.guards)
    return {
      id: cycle.id,
      name: cycle.name,
      starts_on: cycle.startsOn,
      ends_on: cycle.endsOn,
      evaluation_policy: cycle.evaluationPolicy,
      goals_procedure_key: cycle.goalsProcedureKey,
      evaluation_procedure_key: cycle.evaluationProcedureKey,
      created_by_account_id: cycle.createdByAccountId,
      created_at: cycle.createdAt,
      goal_approval: workflows[0],
      evaluation_approval: workflows[1],
    }
  })
  return c.json(result)
})
