import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsVehicleReferencedByDriving } from "@open-base/core/safety/driving/interface/queries/is-vehicle-referenced-by-driving"
import { DeleteVehicle } from "@open-base/core/asset/vehicle/application/delete-vehicle"
import { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"

const params = z.strictObject({ vehicle: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と社用車の台帳の変更権限を検査し、車両を読んだ最新の版で全ての版ごと消す。酒気帯びの確認か運転の日誌のどれかの版が車両を指していれば断る
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("vehicle:write", "vehicle:read")
    const context = withRevisionAccess(c, actor)
    const vehicleRepository = new VehicleRepository(context)
    const { vehicle: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const deleteVehicle = new DeleteVehicle(context, {
      vehicleRepository,
    })
    const result = await deleteVehicle.execute({
      id,
      expected_revision,
      isReferenced: await new IsVehicleReferencedByDriving(context).execute({ vehicleId: id }),
      drivingGuard: new IsVehicleReferencedByDriving(context).guard({ vehicleId: id }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
