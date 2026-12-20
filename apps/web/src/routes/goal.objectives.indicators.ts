import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareObjectiveActor } from "@/api/http/prepare-objective-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { objectiveIndicatorCommandSchema } from "@open-base/core/goal/objective/domain/objective-command"
import { saveObjectiveIndicator } from "@open-base/core/goal/objective/application/save-objective-indicator"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と目標の参照権限を検査し、閲覧の範囲に入る目標の指標だけを返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema.safeExtend({ objective_id: z.uuid().lowercase().optional() }),
  ),
  async (c) => {
    const actor = await prepareObjectiveActor(c, "objective:read")
    const query = c.req.valid("query")
    const data = await new ObjectiveIndicatorRepository(actor).list(query, actor.viewer)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と目標の変更権限を検査し、測る目標を登録した人か今の責任者に限り、目標が有効で管理できることを版の追記と同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", objectiveIndicatorCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareObjectiveActor(c, "objective:write")
    const result = await saveObjectiveIndicator(
      {
        indicators: new ObjectiveIndicatorRepository(actor),
        objectives: new ObjectiveRepository(actor),
      },
      command,
      key.data,
      actor.indicator,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
