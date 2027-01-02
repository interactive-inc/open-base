import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeletePlanPhase } from "@open-base/core/delivery/plan/application/delete-plan-phase"
import { PlanPhaseRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-phase.repository"
import { PlanReportRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-report.repository"

const params = z.strictObject({ phase: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と工程の管理権限を検査し、読んだ最新の版の工程を全ての版ごと消す。子、後の工程、作業報告の残る工程は消さず、版を削除と同じバッチで照合する
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("plan:write")
    const context = withRevisionAccess(c, actor)
    const { phase } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const phasesRepository = new PlanPhaseRepository(context)
    const reportsRepository = new PlanReportRepository(context)
    const deletePlanPhase = new DeletePlanPhase(context, {
      phasesRepository,
      reportsRepository,
    })
    const result = await deletePlanPhase.execute({ id: phase, expected_revision })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
