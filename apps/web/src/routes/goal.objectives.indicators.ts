import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ObjectiveIndicatorValue } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { RecordObjectiveIndicator } from "@open-base/core/goal/objective/application/record-objective-indicator"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"

// @authorization permission - 在籍と目標の参照権限を検査し、閲覧の範囲に入る目標の指標だけを返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema.safeExtend({ objective_id: z.uuid().lowercase().optional() }),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor("objective:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const viewer = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const objectiveIndicatorRepository = new ObjectiveIndicatorRepository(context)
    const data = await objectiveIndicatorRepository.list(query, viewer)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と目標の変更権限を検査し、測る目標を登録した人か今の責任者に限り、目標が有効で管理できることを版の追記と同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", ObjectiveIndicatorValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("objective:write", "objective:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const viewer = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)

    const context = withRevisionAccess(c, actor)
    const indicatorsRepository = new ObjectiveIndicatorRepository(context)
    const objectivesRepository = new ObjectiveRepository(context)
    const recordObjectiveIndicator = new RecordObjectiveIndicator(context, {
      indicatorsRepository,
      objectivesRepository,
      viewer,
    })
    const result = await recordObjectiveIndicator.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
