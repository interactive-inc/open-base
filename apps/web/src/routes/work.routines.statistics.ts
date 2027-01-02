import { rethrowRoutineFailure } from "@/api/http/work/rethrow-routine-failure"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireRoutinePermission } from "@/api/http/work/require-routine-permission"
import { statisticsQuery } from "@/api/http/work/routine-statistics-query"
import { ReadRoutineStatistics } from "@open-base/core/work/routine/interface/queries/read-routine-statistics"

// @authorization permission - 実行履歴の参照権限を集計と同じバッチで再確認する
export const GET = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("query", statisticsQuery),
  requireRoutinePermission("routine:read"),
  async (c) => {
    const statistics = new ReadRoutineStatistics(c)
    const result = await statistics
      .execute({
        access: c.var.routineAccess,
        ...c.req.valid("query"),
      })
      .catch(rethrowRoutineFailure)
    return c.json(result)
  },
)
