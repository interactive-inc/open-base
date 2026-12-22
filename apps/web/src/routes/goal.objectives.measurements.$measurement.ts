import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteObjectiveMeasurement } from "@open-base/core/goal/objective/application/delete-objective-measurement"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"

const params = z.strictObject({ measurement: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と実績値の記録権限を検査し、最新の版を記録した人か測る目標の登録した人か今の責任者だけが、読んだ最新の版で実績値を全ての版ごと消す。版と消せる人を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("objective:record", "objective:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const viewer = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)

    const context = withRevisionAccess(c, actor)
    const { measurement: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const measurementsRepository = new ObjectiveMeasurementRepository(context)
    const objectivesRepository = new ObjectiveRepository(context)
    const deleteObjectiveMeasurement = new DeleteObjectiveMeasurement(context, {
      measurementsRepository,
      objectivesRepository,
    })
    const result = await deleteObjectiveMeasurement.execute({
      id,
      expected_revision,
      viewer: viewer,
    })
    if (result === "objective_measurement_unavailable")
      throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
