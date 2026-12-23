import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireRoutinePermission } from "@/api/http/work/require-routine-permission"
import { WorkExecutionRepository } from "@open-base/core/work/routine/infrastructure/repositories/work.repository"

// @authorization permission - 実行の記録権限を要求し、訂正として参照されていない実行履歴を、誰の報告でも一件消す
export const DELETE = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.strictObject({ run: z.uuid().lowercase() })),
  zValidator("query", z.strictObject({ reporter_account_id: z.uuid().lowercase() })),
  requireRoutinePermission("routine:record"),
  async (c) => {
    const access = c.var.routineAccess
    const run = c.req.valid("param").run
    const reporterAccountId = c.req.valid("query").reporter_account_id
    const workExecutionRepository = new WorkExecutionRepository(c)
    const deleted = await workExecutionRepository.deleteRun(access, reporterAccountId, run)
    if (deleted instanceof ApplicationError) {
      throw toHttpException(deleted)
    }
    if (deleted === null) {
      throw new HTTPException(404)
    }
    return c.json(deleted)
  },
)
