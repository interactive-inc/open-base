import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareAssetActor } from "@/api/http/prepare-asset-actor"
import { deleteBooking } from "@open-base/core/asset/booking/application/delete-booking"
import { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ booking: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と施設予約台帳の変更権限を検査し、予約した本人の予約だけを、始まった後も読んだ最新の版で全ての版ごと消す。版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await prepareAssetActor(c, "booking:write")
    const { booking: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const result = await deleteBooking(
      new BookingRepository(actor),
      { id, expected_revision },
      actor.employeeId,
    )
    if (result === "booking_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
