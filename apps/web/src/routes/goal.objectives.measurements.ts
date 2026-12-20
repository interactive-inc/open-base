import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareObjectiveActor } from "@/api/http/prepare-objective-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { objectiveMeasurementCommandSchema } from "@open-base/core/goal/objective/domain/objective-command"
import { saveObjectiveMeasurement } from "@open-base/core/goal/objective/application/save-objective-measurement"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema
  .safeExtend({
    objective_id: z.uuid().lowercase().optional(),
    indicator_id: z.uuid().lowercase().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to)

// @authorization permission - 在籍と目標の参照権限を検査し、閲覧の範囲に入る目標の実績値だけを記録した時点の指標の定義と返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareObjectiveActor(c, "objective:read")
    const query = c.req.valid("query")
    const data = await new ObjectiveMeasurementRepository(actor).list(query, actor.viewer)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と実績値の記録権限を検査し、閲覧の範囲に入る有効な目標に限り、範囲と指標の最新の版を版の追記と同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", objectiveMeasurementCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareObjectiveActor(c, "objective:record")
    const result = await saveObjectiveMeasurement(
      {
        measurements: new ObjectiveMeasurementRepository(actor),
        indicators: new ObjectiveIndicatorRepository(actor),
        objectives: new ObjectiveRepository(actor),
      },
      command,
      key.data,
      actor.measurement,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
