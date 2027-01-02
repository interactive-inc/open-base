import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { IsFacilityBooked } from "@open-base/core/asset/booking/interface/queries/is-facility-booked"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { RecordAsset } from "@open-base/core/asset/equipment/application/record-asset"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { assetInputSchema } from "@/api/http/asset/asset-input"
import { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const querySchema = catalogQuerySchema.safeExtend({
  not_inspected_since: z.iso.date().optional(),
  inspection_result: z.enum(["present", "damaged", "missing"]).optional(),
})

// @authorization permission - 在籍と備品台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("equipment:read")

    const context = withRevisionAccess(c, actor)
    const repository = new AssetRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と備品台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", assetInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("equipment:write", "equipment:read")

    const context = withRevisionAccess(c, actor)
    const repository = new AssetRepository(context)
    const recordAsset = new RecordAsset(context, {
      assetRepository: repository,
    })
    const proof = await new IsFacilityBooked(context).execute({ id: command.id, now: actor.now })
    const result = await recordAsset.execute({
      ...command,
      key: key.data,
      employeeId: actor.employeeId,
      now: actor.now,
      today: c.var.businessDateOf(actor.now.toISOString()),
      isHolderActive:
        command.holder_id !== null && (await c.var.employees.active([command.holder_id])),
      isFacilityBooked: proof.booked,
      bookingGuard: proof.guard,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
