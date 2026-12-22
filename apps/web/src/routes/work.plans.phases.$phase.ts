import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { PlanReferences } from "@/api/http/plan-references"
import { DeletePlanPhase } from "@open-base/core/work/plan/application/delete-plan-phase"
import { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"

const params = z.strictObject({ phase: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と工程の管理権限を検査し、読んだ最新の版の工程を全ての版ごと消す。子、後の工程、作業報告の残る工程は消さず、案件が締められていないことと版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("plan:write")
    const references = new PlanReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const { phase } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const phasesRepository = new PlanPhaseRepository(context)
    const reportsRepository = new PlanReportRepository(context)
    const deletePlanPhase = new DeletePlanPhase(context, {
      phasesRepository,
      reportsRepository,
      ...references.plan,
    })
    const result = await deletePlanPhase.execute({ id: phase, expected_revision })
    if (result === "plan_phase_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
