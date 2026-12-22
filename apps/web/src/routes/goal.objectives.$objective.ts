import { objectiveDeletionGuards } from "@/api/http/objective-reference"
import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteObjective } from "@open-base/core/goal/objective/application/delete-objective"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"

const params = z.strictObject({ objective: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と目標の変更権限を検査し、登録した人か今の責任者だけが、読んだ最新の版で目標を全ての版ごと消す。上位に置く目標、指標、実績値、案件と営業目標からの参照が残れば断り、版と参照を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("objective:write", "objective:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const viewer = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)

    const context = withRevisionAccess(c, actor)
    const { objective: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const objectivesRepository = new ObjectiveRepository(context)
    const deleteObjective = new DeleteObjective(context, {
      objectivesRepository,
      viewer,
      unreferenced: (id) => objectiveDeletionGuards(c, id),
    })
    const result = await deleteObjective.execute({ id, expected_revision })
    if (result === "objective_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
