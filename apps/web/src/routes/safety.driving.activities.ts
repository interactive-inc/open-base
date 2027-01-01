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
import { drivingActivityInputSchema } from "@/api/http/safety/driving-activity-input"
import { RecordDrivingActivity } from "@open-base/core/safety/driving/application/record-driving-activity"
import { IsDrivingManager } from "@open-base/core/safety/driving/interface/queries/is-driving-manager"
import { DrivingActivityRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-activity.repository"

const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    kind: z.enum(["plan", "roll_call", "training"]).optional(),
    vehicle_id: z.uuid().lowercase().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((q) => !q.history || q.id !== undefined)

// @authorization permission - 在籍と安全運転の参照権限を確かめ、選任中の管理者と全員の参照権限を持つ人以外には本人の版だけを、監査を記録してから返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("driving:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const drivingActivityRepository = new DrivingActivityRepository(context)
    const data = await drivingActivityRepository.list(query, {
      all: actor.permissionKeys.has("driving:read:all"),
      employeeId: actor.employeeId,
      today: c.var.businessDateOf(actor.now.toISOString()),
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 安全運転の参照と変更の権限を持つ選任中の管理者だけが版を記録する。運行計画と点呼は車両の参照権限も必要
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", drivingActivityInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("driving:write", "driving:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    if (
      !(await new IsDrivingManager(context).execute({ employeeId: actor.employeeId, date: today }))
    ) {
      throw new HTTPException(403, { message: "driving_manager_required" })
    }
    if (command.kind !== "training") {
      requireReadableFeature(c, actor, { key: "vehicle", message: "vehicle_reference_forbidden" })
    }
    const employees = new Set([command.driver_employee_id])
    if (command.kind === "plan" && command.relief_driver_employee_id) {
      employees.add(command.relief_driver_employee_id)
    }
    if (command.kind === "training") {
      employees.add(command.instructor_employee_id)
    }
    const drivingActivityRepository = new DrivingActivityRepository(context)
    const activity = new RecordDrivingActivity(context, {
      activitiesRepository: drivingActivityRepository,
    })
    const result = await activity.execute({
      ...command,
      key: key.data,
      today,
      now: actor.now,
      employeeId: actor.employeeId,
      areEmployeesRegistered: await c.var.employees.allExistOn([...employees], today),
      isVehicleRegistered:
        command.kind === "training" ||
        (await new IsVehicleRegistered(context).execute({ id: command.vehicle_id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
