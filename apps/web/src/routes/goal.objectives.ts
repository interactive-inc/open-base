import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareObjectiveActor } from "@/api/http/prepare-objective-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { objectiveCommandSchema } from "@open-base/core/goal/objective/domain/objective-command"
import { saveObjective } from "@open-base/core/goal/objective/application/save-objective"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema.safeExtend({
  organization_id: z.uuid().lowercase().optional(),
  parent_id: z.uuid().lowercase().optional(),
  active_on: z.iso.date().optional(),
})

// @authorization permission - 在籍と目標の参照権限を検査し、登録した人、責任者、明示した閲覧者、範囲に含めた担当の組織を主務とする人の目標だけを返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareObjectiveActor(c, "objective:read")
    const query = c.req.valid("query")
    const data = await new ObjectiveRepository(actor).list(query, actor.viewer)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と目標の変更権限を検査し、変更は登録した人か今の責任者に限り、担当の組織、責任者、閲覧者の今日の状態と、上位の目標の閲覧を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", objectiveCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareObjectiveActor(c, "objective:write")
    const result = await saveObjective(
      { objectives: new ObjectiveRepository(actor) },
      command,
      key.data,
      actor.objective,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
