import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteObjectiveIndicator } from "@open-base/core/goal/objective/application/delete-objective-indicator"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"

const params = z.strictObject({ indicator: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と目標の変更権限を検査し、測る目標の登録した人か今の責任者だけが、読んだ最新の版で指標を全ての版ごと消す。実績値が残る指標は断り、版と管理者を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("objective:write", "objective:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const viewer = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)

    const context = withRevisionAccess(c, actor)
    const { indicator: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const indicatorsRepository = new ObjectiveIndicatorRepository(context)
    const objectivesRepository = new ObjectiveRepository(context)
    const deleteObjectiveIndicator = new DeleteObjectiveIndicator(context, {
      indicatorsRepository,
      objectivesRepository,
    })
    const result = await deleteObjectiveIndicator.execute({
      id,
      expected_revision,
      viewer: viewer,
    })
    if (result === "objective_indicator_unavailable")
      throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
