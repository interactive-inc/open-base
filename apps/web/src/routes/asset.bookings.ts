import { saveBooking } from "@open-base/core/asset/booking/application/save-booking"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareAssetActor } from "@/api/http/prepare-asset-actor"
import { bookingCommandSchema } from "@open-base/core/asset/booking/domain/booking-command"
import { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と施設予約台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareAssetActor(c, "booking:read")
    const repository = new BookingRepository(actor)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と施設予約台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", bookingCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareAssetActor(c, "booking:write")
    const repository = new BookingRepository(actor)
    const result = await saveBooking(
      repository,
      command,
      key.data,
      actor.employeeId,
      actor.now,
      actor.available,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
