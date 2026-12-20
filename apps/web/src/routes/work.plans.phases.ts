import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { preparePlanActor } from "@/api/http/prepare-plan-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { planPhaseCommandSchema } from "@open-base/core/work/plan/domain/plan-command"
import { savePlanPhase } from "@open-base/core/work/plan/application/save-plan-phase"
import { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema.safeExtend({
  project_id: z.uuid().lowercase().optional(),
  parent_id: z.uuid().lowercase().optional(),
})

// @authorization permission - 在籍と工程の参照権限を検査し、工程と節目の版を当初の予定との差とともに返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await preparePlanActor(c, "plan:read")
    const query = c.req.valid("query")
    const data = await new PlanPhaseRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と工程の管理権限を検査し、案件が締められていないことを保存と同じバッチで、担当者の今日の在籍をCompanyの名簿で照合し、依存の循環をドメインとtriggerの両方で拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", planPhaseCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await preparePlanActor(c, "plan:write")
    const result = await savePlanPhase(
      { phases: new PlanPhaseRepository(actor) },
      command,
      key.data,
      actor.plan,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
