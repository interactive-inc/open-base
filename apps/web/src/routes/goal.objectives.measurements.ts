import { objectiveMeasurementInputSchema } from "@/api/http/goal/objective-measurement-input"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { RecordObjectiveMeasurement } from "@open-base/core/goal/objective/application/record-objective-measurement"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"
import { ReadIndicatorSummary } from "@open-base/core/goal/objective/interface/queries/read-indicator-summary"

const summaryQuerySchema = z
  .strictObject({
    summary: z.literal("true"),
    indicator_id: z.uuid().lowercase(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to)

const querySchema = catalogQuerySchema
  .safeExtend({
    objective_id: z.uuid().lowercase().optional(),
    indicator_id: z.uuid().lowercase().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to)

// @authorization permission - 在籍と目標の参照権限を検査し、閲覧の範囲に入る目標の実績値だけを記録した時点の指標の定義と返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", z.union([summaryQuerySchema, querySchema])),
  async (c) => {
    const actor = await c.var.requireEmployedActor("objective:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const viewer = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    if ("summary" in query) {
      const data = await new ReadIndicatorSummary(context).execute({
        viewer,
        indicatorId: query.indicator_id,
        from: query.from,
        to: query.to,
      })
      return c.json({ data, next_offset: null })
    }
    const objectiveMeasurementRepository = new ObjectiveMeasurementRepository(context)
    const data = await objectiveMeasurementRepository.list(query, viewer)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と実績値の記録権限を検査し、閲覧の範囲に入る有効な目標に限り、範囲を版の追記と同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", objectiveMeasurementInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("objective:record", "objective:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const viewer = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)

    const context = withRevisionAccess(c, actor)
    const measurementsRepository = new ObjectiveMeasurementRepository(context)
    const indicatorsRepository = new ObjectiveIndicatorRepository(context)
    const objectivesRepository = new ObjectiveRepository(context)
    const recordObjectiveMeasurement = new RecordObjectiveMeasurement(context, {
      measurementsRepository,
      indicatorsRepository,
      objectivesRepository,
    })
    const result = await recordObjectiveMeasurement.execute({
      ...command,
      key: key.data,
      today,
      viewer,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
