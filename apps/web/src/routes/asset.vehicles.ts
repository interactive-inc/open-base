import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { vehicleInputSchema } from "@/api/http/asset/vehicle-input"
import { RecordVehicle } from "@open-base/core/asset/vehicle/application/record-vehicle"
import { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"

// @authorization permission - 在籍と社用車の台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("vehicle:read")
    const context = withRevisionAccess(c, actor)
    const vehicleRepository = new VehicleRepository(context)
    const query = c.req.valid("query")
    const data = await vehicleRepository.list(query)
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
