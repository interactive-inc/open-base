import { rethrowRoutineFailure } from "@/api/http/work/rethrow-routine-failure"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { heartbeatInput } from "@/api/http/work/routine-heartbeat-input"
import { heartbeatQuery } from "@/api/http/work/routine-heartbeat-query"
import { requireRoutinePermission } from "@/api/http/work/require-routine-permission"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ReadRoutineHeartbeats } from "@open-base/core/work/routine/interface/queries/read-routine-heartbeats"
import { RoutineHeartbeatRepository } from "@open-base/core/work/routine/infrastructure/repositories/routine-heartbeat.repository"

// @authorization permission - 業務実行を読める人だけが担当と稼働状況を照会できる
export const GET = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("query", heartbeatQuery),
  requireRoutinePermission("routine:read"),
  async (c) => {
    const query = c.req.valid("query")
    const data = await new ReadRoutineHeartbeats(c)
      .execute({
        access: c.var.routineAccess,
        ...query,
      })
      .catch(rethrowRoutineFailure)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 機械資格の担当Agentに限り、有効な業務の版と割当端末を保存時にも照合する
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("json", heartbeatInput),
  requireRoutinePermission("routine:record"),
  async (c) => {
    const repository = new RoutineHeartbeatRepository(c)
    const result = await repository
      .record(c.var.routineAccess, c.req.valid("json"))
      .catch(rethrowRoutineFailure)
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
