import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { IsVehicleRegistered } from "@open-base/core/asset/vehicle/interface/queries/is-vehicle-registered"
import { DrivingRetentionValue } from "@open-base/core/safety/driving/domain/values/driving-retention.value"
import { IsDrivingManager } from "@open-base/core/safety/driving/interface/queries/is-driving-manager"
import { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import { alcoholCheckInputSchema } from "@/api/http/safety/alcohol-check-input"
import { RecordAlcoholCheck } from "@open-base/core/safety/driving/application/record-alcohol-check"
import { AlcoholCheckRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-check.repository"

/** 記録の識別子と運転者で絞る。本文では検索しない。 */
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    driver_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    retention_ended_before: z.iso.date().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || (query.id !== undefined && !query.retention_ended_before))

// @authorization permission - 在籍と安全運転の記録の参照権限を検査し、全員の確認は今日選任されている管理者と全員を読む権限を持つ人だけに、ほかの人には本人の確認だけを返す。返す前に読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("driving:read")
    const context = withRevisionAccess(c, actor)
    const alcoholCheckRepository = new AlcoholCheckRepository(context)
    const query = c.req.valid("query")
    const today = c.var.businessDateOf(actor.now.toISOString())
    if (query.retention_ended_before && query.retention_ended_before > today) {
      throw new HTTPException(400, { message: "retention_cutoff_in_future" })
    }
    const readsEveryone =
      actor.permissionKeys.has("driving:read:all") ||
      (await new IsDrivingManager(context).execute({ employeeId: actor.employeeId, date: today }))
    if (
      !readsEveryone &&
      query.driver_employee_id !== undefined &&
      query.driver_employee_id !== actor.employeeId
    ) {
      throw new HTTPException(403, { message: "alcohol_check_reader_required" })
    }
    const driverEmployeeId = readsEveryone ? query.driver_employee_id : actor.employeeId
    const rows = await alcoholCheckRepository.list({
      id: query.id,
      driverEmployeeId,
      retentionBefore: query.retention_ended_before,
      manager:
        readsEveryone && !actor.permissionKeys.has("driving:read:all")
          ? { employeeId: actor.employeeId, date: today }
          : undefined,
      history: query.history,
      offset: query.offset,
      limit: query.limit,
    })
    const data = rows.map((row) => ({
      ...row,
      /** 記録を保存する最後の日。 */
      retain_until: new DrivingRetentionValue({
        target: "alcohol_check",
        last_recorded_on: row.recorded_on,
      }).retainUntil,
    }))
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と安全運転の記録の変更権限を検査し、運転者と確認した人が名簿にいて、車両が社用車の台帳にあることを確かめて版を足す。検知の結果から運転してよいかは判定しない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", alcoholCheckInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("driving:write", "driving:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    requireReadableFeature(c, actor, { key: "vehicle", message: "vehicle_reference_forbidden" })
    const [driverExists, checkerExists] = await Promise.all([
      c.var.employees.exists(command.driver_employee_id),
      c.var.employees.exists(command.checker_employee_id),
    ])
    const areEmployeesRegistered = driverExists && checkerExists
    const context = withRevisionAccess(c, actor)
    const alcoholCheckRepository = new AlcoholCheckRepository(context)
    const alcoholDetectorRepository = new AlcoholDetectorRepository(context)
    const recordAlcoholCheck = new RecordAlcoholCheck(context, {
      checksRepository: alcoholCheckRepository,
      detectorsRepository: alcoholDetectorRepository,
    })
    const result = await recordAlcoholCheck.execute({
      ...command,
      key: key.data,
      today,
      now: actor.now,
      areEmployeesRegistered,
      isVehicleRegistered: await new IsVehicleRegistered(context).execute({
        id: command.vehicle_id,
      }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
