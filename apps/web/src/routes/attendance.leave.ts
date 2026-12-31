import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { LeaveGrantRepository } from "@open-base/core/attendance/leave/infrastructure/repositories/leave-grant.repository"
import { RecordLeave } from "@open-base/core/attendance/leave/application/record-leave"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { leaveInputSchema } from "@/api/http/attendance/leave-input"
import { LeaveRepository } from "@open-base/core/attendance/leave/infrastructure/repositories/leave.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と休暇台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("leave:read")
    const zone = c.env.COMPANY_TIME_ZONE
    if (!zone) {
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    }
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const repository = new LeaveRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と休暇台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", leaveInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("leave:write", "leave:read")
    const zone = c.env.COMPANY_TIME_ZONE
    if (!zone) {
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    }
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const repository = new LeaveRepository(context)
    const grants = new LeaveGrantRepository(context)
    const recordLeave = new RecordLeave(context, {
      leaveRepository: repository,
      grants,
    })
    const result = await recordLeave.execute({
      ...command,
      key: key.data,
      employeeId: actor.employeeId,
      now: actor.now,
      zone: zone,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
