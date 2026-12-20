import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareObjectiveActor } from "@/api/http/prepare-objective-actor"
import { deleteObjectiveIndicator } from "@open-base/core/goal/objective/application/delete-objective-indicator"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"

const factory = createFactory<HonoEnv>()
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
    const actor = await prepareObjectiveActor(c, "objective:write")
    const { indicator: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const result = await deleteObjectiveIndicator(
      {
        indicators: new ObjectiveIndicatorRepository(actor),
        objectives: new ObjectiveRepository(actor),
      },
      { id, expected_revision },
      actor.viewer,
    )
    if (result === "objective_indicator_unavailable")
      throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
