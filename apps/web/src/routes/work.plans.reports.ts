import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { preparePlanActor } from "@/api/http/prepare-plan-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { planReportCommandSchema } from "@open-base/core/work/plan/domain/plan-command"
import { savePlanReport } from "@open-base/core/work/plan/application/save-plan-report"
import { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema
  .safeExtend({
    project_id: z.uuid().lowercase().optional(),
    phase_id: z.uuid().lowercase().optional(),
    reporter_id: z.uuid().lowercase().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to)

// @authorization permission - 在籍と工程の参照権限を検査し、作業報告の版を返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await preparePlanActor(c, "plan:read")
    const query = c.req.valid("query")
    const data = await new PlanReportRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と作業報告の記録権限を検査し、記録と訂正で移す先は工程の今の担当者に、訂正と取消は報告した本人に限り、担当と案件が締められていないことを保存と同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", planReportCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await preparePlanActor(c, "plan:report")
    const result = await savePlanReport(
      {
        reports: new PlanReportRepository(actor),
        phases: new PlanPhaseRepository(actor),
      },
      command,
      key.data,
      actor.plan,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
