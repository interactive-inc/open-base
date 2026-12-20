import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { preparePlanActor } from "@/api/http/prepare-plan-actor"
import { deletePlanReport } from "@open-base/core/work/plan/application/delete-plan-report"
import { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"

const factory = createFactory<HonoEnv>()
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
    const actor = await preparePlanActor(c, "plan:report")
    const { report } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const result = await deletePlanReport(
      { reports: new PlanReportRepository(actor) },
      { id: report, expected_revision },
      actor.plan,
    )
    if (result === "plan_report_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
