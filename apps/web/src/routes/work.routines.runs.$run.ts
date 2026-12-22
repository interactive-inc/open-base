import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { WorkExecutionConflict } from "@open-base/core/work/routine/domain/errors"
import { requireRoutinePermission } from "@/lib/routine/http/require-routine-permission"
import { WorkExecutionRepository } from "@open-base/core/work/routine/infrastructure/repositories/work.repository"

// @authorization permission - 人の管理権限を要求し、訂正として参照されていない実行履歴を一件消し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.strictObject({ run: z.uuid() })),
  zValidator("query", z.strictObject({ reporter_account_id: z.uuid() })),
  requireRoutinePermission("routine:manage"),
  async (c) => {
    const access = c.var.routineAccess
    const run = c.req.valid("param").run
    const reporterAccountId = c.req.valid("query").reporter_account_id
    try {
      const workExecutionRepository = new WorkExecutionRepository(c)
      const deleted = await workExecutionRepository.deleteRun(access, reporterAccountId, run)
      if (deleted === null) throw new HTTPException(404)
      return c.json(deleted)
    } catch (error) {
      if (error instanceof WorkExecutionConflict)
        throw new HTTPException(409, { message: error.message })
      throw error
    }
  },
)
