import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { IsFacilityAvailable } from "@open-base/core/asset/equipment/interface/queries/is-facility-available"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordBooking } from "@open-base/core/asset/booking/application/record-booking"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { bookingInputSchema } from "@/api/http/asset/booking-input"
import { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と施設予約台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("booking:read", "equipment:read")

    const context = withRevisionAccess(c, actor)
    const repository = new BookingRepository(context)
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
  zValidator("json", bookingInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "booking:write",
      "booking:read",
      "equipment:read",
    )

    const context = withRevisionAccess(c, actor)
    const repository = new BookingRepository(context)
    const recordBooking = new RecordBooking(context, {
      bookingRepository: repository,
    })
    const proof =
      command.status === "reserved"
        ? await new IsFacilityAvailable(context).execute({ id: command.facility_id })
        : null
    const result = await recordBooking.execute({
      ...command,
      key: key.data,
      employeeId: actor.employeeId,
      now: actor.now,
      isFacilityAvailable: proof?.available ?? false,
      facilityGuard: proof?.guard,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
