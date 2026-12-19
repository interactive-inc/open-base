import { saveShift } from "@open-base/core/attendance/shift/application/save-shift"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareAttendanceActor } from "@/api/http/prepare-attendance-actor"
import { shiftCommandSchema } from "@open-base/core/attendance/shift/domain/shift-command"
import { ShiftRepository } from "@open-base/core/attendance/shift/infrastructure/repositories/shift.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と勤務実績台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareAttendanceActor(c, "shift:read")
    const repository = new ShiftRepository(actor, actor.employeeId)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と勤務実績台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", shiftCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareAttendanceActor(c, "shift:write")
    const repository = new ShiftRepository(actor, actor.employeeId)
    const result = await saveShift(
      repository,
      command,
      key.data,
      actor.employeeId,
      actor.now,
      actor.zone,
      actor.authorize,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
