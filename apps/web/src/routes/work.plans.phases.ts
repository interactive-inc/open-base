import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { PlanPhaseChangeValue } from "@open-base/core/work/plan/domain/values/plan-phase-change.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsProjectOpen } from "@open-base/core/work/project/interface/queries/is-project-open"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { RecordPlanPhase } from "@open-base/core/work/plan/application/record-plan-phase"
import { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"

const querySchema = catalogQuerySchema.safeExtend({
  project_id: z.uuid().lowercase().optional(),
  parent_id: z.uuid().lowercase().optional(),
})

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
  zValidator("json", PlanPhaseChangeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("plan:write")
    const context = withRevisionAccess(c, actor)
    const phasesRepository = new PlanPhaseRepository(context)
    const recordPlanPhase = new RecordPlanPhase(context, {
      phasesRepository,
      isProjectOpen: new IsProjectOpen(context),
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
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
