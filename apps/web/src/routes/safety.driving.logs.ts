import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { ReadDrivingVehicle } from "@open-base/core/asset/vehicle/interface/queries/read-driving-vehicle"
import { drivingLogInputSchema } from "@/api/http/safety/driving-log-input"
import { RecordDrivingLog } from "@open-base/core/safety/driving/application/record-driving-log"
import { IsDrivingManager } from "@open-base/core/safety/driving/interface/queries/is-driving-manager"
import { DrivingLogRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-log.repository"

/** 記録の識別子と車両で絞る。本文では検索しない。 */
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    missing_check: z.enum(["before", "after"]).optional(),
    vehicle_id: z.uuid().lowercase().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || (query.id !== undefined && !query.missing_check))

// @authorization permission - 在籍と安全運転の記録の参照権限を検査し、返す前に読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("driving:read")
    const context = withRevisionAccess(c, actor)
    const drivingLogRepository = new DrivingLogRepository(context)
    const query = c.req.valid("query")
    // 確認の有無から他の運転者の記録を推測できないよう、確認一覧と同じ範囲で絞る。
    const ownOnly =
      query.missing_check &&
      !actor.permissionKeys.has("driving:read:all") &&
      !(await new IsDrivingManager(context).execute({
        employeeId: actor.employeeId,
        date: c.var.businessDateOf(actor.now.toISOString()),
      }))
    const data = await drivingLogRepository.list({
      driverEmployeeId: ownOnly ? actor.employeeId : undefined,
      missingCheck: query.missing_check,
      id: query.id,
      vehicleId: query.vehicle_id,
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

// @authorization permission - 在籍と安全運転の記録の変更権限を検査し、運転者が名簿にいて、車両が社用車の台帳にあることを確かめて版を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", drivingLogInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("driving:write", "driving:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    requireReadableFeature(c, actor, { key: "vehicle", message: "vehicle_reference_forbidden" })
    const context = withRevisionAccess(c, actor)
    const drivingLogRepository = new DrivingLogRepository(context)
    const recordDrivingLog = new RecordDrivingLog(context, {
      logsRepository: drivingLogRepository,
    })
    const basis = await new ReadDrivingVehicle(context).execute({
      id: command.vehicle_id,
      on: c.var.businessDateOf(new Date(command.started_at).toISOString()),
    })
    const result = await recordDrivingLog.execute({
      ...command,
      key: key.data,
      today,
      now: actor.now,
      isEmployeeRegistered: await c.var.employees.exists(command.driver_employee_id),
      isVehicleRegistered: basis !== null,
      vehicleBasis: basis,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
