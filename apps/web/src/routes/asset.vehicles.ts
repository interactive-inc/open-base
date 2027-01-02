import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { vehicleInputSchema } from "@/api/http/asset/vehicle-input"
import { RecordVehicle } from "@open-base/core/fleet/vehicle/application/record-vehicle"
import { CountVehiclesByBase } from "@open-base/core/fleet/vehicle/interface/queries/count-vehicles-by-base"
import { VehicleRepository } from "@open-base/core/fleet/vehicle/infrastructure/repositories/vehicle.repository"

// @authorization permission - 在籍と社用車の台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema
      .safeExtend({
        home_base: z.string().trim().min(1).max(200).optional(),
        expires_by: z.iso.date().optional(),
        group_by: z.literal("home_base").optional(),
      })
      .refine((q) => !q.history || (!q.home_base && !q.expires_by))
      .refine(
        (q) => !q.group_by || (!q.id && !q.search && !q.home_base && !q.expires_by && !q.history),
      ),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor("vehicle:read")
    const context = withRevisionAccess(c, actor)
    const vehicleRepository = new VehicleRepository(context)
    const query = c.req.valid("query")
    const countVehicles = new CountVehiclesByBase(context)
    const data = query.group_by
      ? await countVehicles.execute(query)
      : await vehicleRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社用車の台帳の変更権限を検査し、版を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", vehicleInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("vehicle:write", "vehicle:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const vehicleRepository = new VehicleRepository(context)
    const recordVehicle = new RecordVehicle(context, {
      vehicleRepository,
    })
    const result = await recordVehicle.execute({
      ...command,
      key: key.data,
      context: { today },
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
