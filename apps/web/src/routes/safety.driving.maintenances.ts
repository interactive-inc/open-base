import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import { detectorMaintenanceInputSchema } from "@/api/http/safety/detector-maintenance-input"
import { RecordDetectorMaintenance } from "@open-base/core/safety/driving/application/record-detector-maintenance"
import { DetectorMaintenanceRepository } from "@open-base/core/safety/driving/infrastructure/repositories/detector-maintenance.repository"

/** 記録の識別子と検知器で絞る。本文では検索しない。 */
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    detector_id: z.uuid().lowercase().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と安全運転の記録の参照権限を検査し、返す前に読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("driving:read")
    const context = withRevisionAccess(c, actor)
    const detectorMaintenanceRepository = new DetectorMaintenanceRepository(context)
    const query = c.req.valid("query")
    const data = await detectorMaintenanceRepository.list({
      id: query.id,
      detectorId: query.detector_id,
      history: query.history,
      offset: query.offset,
      limit: query.limit,
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と安全運転の記録の変更権限を検査し、検知器が台帳にあり、行った従業員が名簿にいることを確かめて版を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", detectorMaintenanceInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("driving:write", "driving:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const alcoholDetectorRepository = new AlcoholDetectorRepository(context)
    const detectorMaintenanceRepository = new DetectorMaintenanceRepository(context)
    const recordDetectorMaintenance = new RecordDetectorMaintenance(context, {
      detectorsRepository: alcoholDetectorRepository,
      maintenancesRepository: detectorMaintenanceRepository,
    })
    const result = await recordDetectorMaintenance.execute({
      ...command,
      key: key.data,
      today,
      isEmployeeRegistered: await c.var.employees.exists(command.performer_employee_id),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
