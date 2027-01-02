import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { planReportInputSchema } from "@/api/http/work/plan-report-input"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsProjectOpen } from "@open-base/core/delivery/project/interface/queries/is-project-open"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { RecordPlanReport } from "@open-base/core/delivery/plan/application/record-plan-report"
import { PlanPhaseRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-phase.repository"
import { PlanReportRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-report.repository"

const querySchema = catalogQuerySchema
  .safeExtend({
    project_id: z.uuid().lowercase().optional(),
    phase_id: z.uuid().lowercase().optional(),
    reporter_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to)

// @authorization permission - 在籍と工程の参照権限を検査し、作業報告の版を返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("plan:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const planReportRepository = new PlanReportRepository(context)
    const data = await planReportRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と作業報告の記録権限を検査し、記録と訂正で移す先は工程の今の担当者に、訂正と取消は報告した本人に限り、担当と案件が締められていないことを照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", planReportInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("plan:report")
    const context = withRevisionAccess(c, actor)
    const reportsRepository = new PlanReportRepository(context)
    const phasesRepository = new PlanPhaseRepository(context)
    const phase = await phasesRepository.latest(command.phase_id)
    const recordPlanReport = new RecordPlanReport(context, {
      reportsRepository,
      phasesRepository,
    })
    const result = await recordPlanReport.execute({
      ...command,
      key: key.data,
      employeeId: actor.employeeId,
      today: c.var.businessDateOf(actor.now.toISOString()),
      isProjectOpen:
        phase !== null &&
        (await new IsProjectOpen(context).execute({ projectId: phase.version.project_id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
