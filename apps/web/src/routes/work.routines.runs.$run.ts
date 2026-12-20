import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { WorkExecutionConflict } from "@open-base/core/work/routine/domain/errors"
import { prepareRoutineAccess } from "@/lib/routine/http/prepare-routine-access"
import { WorkExecutionRepository } from "@open-base/core/work/routine/infrastructure/repositories/work.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 人の管理権限を要求し、訂正として参照されていない実行履歴を一件消し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.strictObject({ run: z.uuid() })),
  zValidator("query", z.strictObject({ reporter_account_id: z.uuid() })),
  async (c) => {
    const access = await prepareRoutineAccess(c, "routine:manage")
    const { run } = c.req.valid("param")
    const { reporter_account_id } = c.req.valid("query")
    try {
      const deleted = await new WorkExecutionRepository(access).deleteRun(reporter_account_id, run)
      if (deleted === null) throw new HTTPException(404)
      return c.json(deleted)
    } catch (error) {
      if (error instanceof WorkExecutionConflict)
        throw new HTTPException(409, { message: error.message })
      throw error
    }
  },
)
