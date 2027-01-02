import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { planPhaseInputSchema } from "@/api/http/work/plan-phase-input"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsProjectOpen } from "@open-base/core/delivery/project/interface/queries/is-project-open"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { RecordPlanPhase } from "@open-base/core/delivery/plan/application/record-plan-phase"
import { PlanPhaseRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-phase.repository"

const querySchema = catalogQuerySchema
  .safeExtend({
    project_id: z.uuid().lowercase().optional(),
    parent_id: z.uuid().lowercase().optional(),
    overdue_on: z.iso.date().optional(),
    baseline_revision: z.coerce.number().int().positive().max(2147483647).optional(),
  })
  .refine(
    (query) =>
      (query.overdue_on === undefined || !query.history) &&
      (query.baseline_revision === undefined || (!query.history && query.id !== undefined)),
  )

// @authorization permission - 在籍と工程の参照権限を検査し、工程と節目の版を当初の予定との差とともに返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("plan:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const planPhaseRepository = new PlanPhaseRepository(context)
    const data = await planPhaseRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と工程の管理権限を検査し、案件が締められていないことと、担当者の今日の在籍をCompanyの名簿で照合し、依存の循環をドメインとtriggerの両方で拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", planPhaseInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("plan:write")
    const context = withRevisionAccess(c, actor)
    const phasesRepository = new PlanPhaseRepository(context)
    // 工程の案件は変えられないので、版があれば保存済みの版の案件を確かめる。
    const latest = await phasesRepository.latest(command.id)
    const recordPlanPhase = new RecordPlanPhase(context, {
      phasesRepository,
    })
    const result = await recordPlanPhase.execute({
      ...command,
      key: key.data,
      isAssigneeActive:
        command.assignee_id !== null &&
        (await c.var.employees.allActiveOn(
          [command.assignee_id],
          c.var.businessDateOf(actor.now.toISOString()),
        )),
      isProjectOpen: await new IsProjectOpen(context).execute({
        projectId: latest?.version.project_id ?? command.project_id,
      }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
