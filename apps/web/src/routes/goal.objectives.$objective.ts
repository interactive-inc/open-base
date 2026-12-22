import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { IsObjectiveReferencedByProjects } from "@open-base/core/work/project/interface/queries/is-objective-referenced-by-projects"
import { IsObjectiveReferencedByTargets } from "@open-base/core/commerce/target/interface/queries/is-objective-referenced-by-targets"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteObjective } from "@open-base/core/goal/objective/application/delete-objective"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"

const params = z.strictObject({ objective: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と目標の変更権限を検査し、閲覧できる人が、読んだ最新の版で目標を全ての版ごと消す。上位に置く目標、指標、実績値、案件と営業目標からの参照が残れば断り、版と閲覧の範囲を削除と同じバッチで照合する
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
    const deleteObjective = new DeleteObjective(context, { objectivesRepository })
    const isReferenced =
      (await new IsObjectiveReferencedByProjects(context).execute({ objectiveId: id })) ||
      (await new IsObjectiveReferencedByTargets(context).execute({ objectiveId: id }))
    const result = await deleteObjective.execute({ id, expected_revision, viewer, isReferenced })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
