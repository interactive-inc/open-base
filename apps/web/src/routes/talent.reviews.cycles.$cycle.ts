import { ProcedureKeyValue } from "@open-base/core/system/workflow/domain/values/procedure-key.value"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import { reviewCycleResponse } from "@/api/http/talent/review-cycle-response"
import { requireReviewAccess } from "@/api/http/talent/require-review-access"
import { ReadSystemProcedure } from "@open-base/core/system/workflow/interface/queries/read-system-procedure"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { z } from "zod"

const cycleParams = z.strictObject({ cycle: z.uuid().lowercase() })

// @authorization permission - 現在の閲覧権限と在籍を確認し、固定した承認規程を開示する
export const GET = factory.createHandlers(zValidator("param", cycleParams), async (c) => {
  const { context } = await requireReviewAccess(c, "review:read")
  const { cycle: id } = c.req.valid("param")
  const reviewCycleRepository = new ReviewCycleRepository(context)
  const cycle = await reviewCycleRepository.find(id)
  if (cycle instanceof ApplicationError) {
    throw toHttpException(cycle)
  }
  if (cycle === null) {
    throw new HTTPException(404, { message: "cycle_not_found" })
  }
  const readProcedure = new ReadSystemProcedure(context)
  const definitions = await Promise.all(
    [cycle.goalsProcedureKey, cycle.evaluationProcedureKey].map((key) =>
      readProcedure.execute({ key: new ProcedureKeyValue({ value: key }).value }),
    ),
  )
  const workflows = definitions.map((definition) => {
    if (definition === null || definition instanceof Error || definition.revision !== 1) {
      throw new HTTPException(503, { message: "review_procedure_unavailable" })
    }
    const policy = CompanyProcedureDecisionValue.parse(JSON.parse(definition.decisionPolicyJson))
    if (policy instanceof Error) {
      throw new HTTPException(503, { message: "approval_policy_unavailable" })
    }
    return { revision: definition.revision, workflow: policy.workflow }
  })
  await context.env.DB.batch([...context.var.revisions.access.guards])
  const result = {
    ...reviewCycleResponse(cycle),
    goal_approval: workflows[0],
    evaluation_approval: workflows[1],
  }
  return c.json(result)
})
