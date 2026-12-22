import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { PlanReferences } from "@/api/http/work/plan-references"
import { DeletePlanReport } from "@open-base/core/work/plan/application/delete-plan-report"
import { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"

const params = z.strictObject({ report: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と作業報告の記録権限を検査し、報告した本人の報告だけを読んだ最新の版で全ての版ごと消す。案件が締められていないことと版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("plan:report")
    const references = new PlanReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const { report } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const reportsRepository = new PlanReportRepository(context)
    const deletePlanReport = new DeletePlanReport(context, {
      reportsRepository,
      ...references.plan,
    })
    const result = await deletePlanReport.execute({ id: report, expected_revision })
    if (result instanceof ApplicationError) throw toHttpException(result)
    return c.json(result)
  },
)
