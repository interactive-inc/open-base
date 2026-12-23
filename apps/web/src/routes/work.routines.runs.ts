import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { executionInput } from "@/api/http/work/routine-run-input"
import { executionQuery } from "@/api/http/work/routine-run-query"
import { requireRoutinePermission } from "@/api/http/work/require-routine-permission"
import { RoutineRunValue } from "@open-base/core/work/routine/domain/values/routine-run.value"
import { WorkExecutionRepository } from "@open-base/core/work/routine/infrastructure/repositories/work.repository"

// @authorization permission - 業務実行台帳の参照権限を要求する
export const GET = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("query", executionQuery),
  requireRoutinePermission("routine:read"),
  async (c) => {
    const access = c.var.routineAccess
    const query = c.req.valid("query")
    const workExecutionRepository = new WorkExecutionRepository(c)
    const data = await workExecutionRepository.executions(access, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 記録権限と認証済みの報告者を検査し、機械認証では担当agentを照合する
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("json", executionInput),
  requireRoutinePermission("routine:record"),
  async (c) => {
    const access = c.var.routineAccess
    const input = c.req.valid("json")
    const repository = new WorkExecutionRepository(c)
    const result = await repository.record(access, new RoutineRunValue(input))
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
