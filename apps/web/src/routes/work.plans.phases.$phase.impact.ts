import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { preparePlanActor } from "@/api/http/prepare-plan-actor"
import { readPlanImpact } from "@open-base/core/work/plan/application/read-plan-impact"
import { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ phase: z.uuid().lowercase() })

// @authorization permission - 在籍と工程の参照権限を検査し、遅れた工程の後の工程と親の工程を同じ案件の最新の版から返し、読んだ版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await preparePlanActor(c, "plan:read")
  const { phase } = c.req.valid("param")
  const result = await readPlanImpact({ phases: new PlanPhaseRepository(actor) }, phase)
  if (typeof result === "string") throw new HTTPException(404, { message: result })
  await actor.disclose("plan_phase", [
    { id: result.phase.id, revision: result.phase.revision },
    ...result.affected.map((item) => ({ id: item.id, revision: item.revision })),
  ])
  return c.json(result)
})
