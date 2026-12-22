import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ReadPlanImpact } from "@open-base/core/work/plan/interface/queries/read-plan-impact"

const params = z.strictObject({ phase: z.uuid().lowercase() })

// @authorization permission - 在籍と工程の参照権限を検査し、遅れた工程の後の工程と親の工程を同じ案件の最新の版から返し、読んだ版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("plan:read")
  c.var.businessDateOf(actor.now.toISOString())
  const context = withRevisionAccess(c, actor)
  const { phase } = c.req.valid("param")
  const readPlanImpact = new ReadPlanImpact(context)
  const result = await readPlanImpact.execute({
    phaseId: phase,
  })
  if (result instanceof ApplicationError) throw toHttpException(result)
  await actor.disclose("plan_phase", [
    { id: result.phase.id, revision: result.phase.revision },
    ...result.affected.map((item) => ({ id: item.id, revision: item.revision })),
  ])
  return c.json(result)
})
