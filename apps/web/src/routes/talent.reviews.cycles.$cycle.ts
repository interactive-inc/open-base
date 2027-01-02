import { ReadReviewProgress } from "@open-base/core/review/review/interface/queries/read-review-progress"
import { ProcedureKeyValue } from "@open-base/core/approval/workflow/domain/values/procedure-key.value"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { ReviewCycleRepository } from "@open-base/core/review/review/infrastructure/repositories/review-cycle.repository"
import { reviewCycleResponse } from "@/api/http/talent/review-cycle-response"
import { requireReviewAccess } from "@/api/http/talent/require-review-access"
import { ReadSystemProcedure } from "@open-base/core/approval/workflow/interface/queries/read-system-procedure"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import { z } from "zod"

const cycleParams = z.strictObject({ cycle: z.uuid().lowercase() })

// @authorization permission - 現在の閲覧権限と在籍を確認し、固定した承認規程を開示する。進捗だけの照会は評価期間の管理と在籍を求め、個人の内容は開示しない
export const GET = factory.createHandlers(
  zValidator("param", cycleParams),
  zValidator("query", z.strictObject({ progress: z.literal("true").optional() })),
  async (c) => {
    const { progress } = c.req.valid("query")
    const { context } = await requireReviewAccess(c, progress ? "review:manage" : "review:read")
    const { cycle: id } = c.req.valid("param")
    const reviewCycleRepository = new ReviewCycleRepository(context)
    const cycle = await reviewCycleRepository.find(id)
    if (cycle instanceof ApplicationError) {
      throw toHttpException(cycle)
    }
    if (cycle === null) {
      throw new HTTPException(404, { message: "cycle_not_found" })
    }
    if (progress) {
      const today = c.var.businessDateOf(context.var.revisions.access.now.toISOString())
      const rosterOn =
        today < cycle.startsOn ? cycle.startsOn : today > cycle.endsOn ? cycle.endsOn : today
      const result = await new ReadReviewProgress(context).execute({
        cycleId: id,
        rosterOn,
        targetEmployeeIds: cycle.targetEmployeeIds,
      })
      if (result instanceof ApplicationError) {
        throw toHttpException(result)
      }
      return c.json(result)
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
  },
)
