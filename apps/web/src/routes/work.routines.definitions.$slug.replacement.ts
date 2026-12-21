import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { workSlug } from "@open-base/core/work/routine/domain/work-input"
import { WorkExecutionConflict } from "@open-base/core/work/routine/domain/errors"
import { prepareRoutineAccess } from "@/lib/routine/http/prepare-routine-access"
import { WorkExecutionRepository } from "@open-base/core/work/routine/infrastructure/repositories/work.repository"

const factory = createFactory<HonoEnv>()
const revision = z.number().int().positive().max(2147483647)

// @authorization permission - 人の管理権限を要求し、定義の実行履歴を全て別の利用中の定義の最新の版へ移してから定義を消す。移した件数と移す先を監査に残す
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.strictObject({ slug: workSlug })),
  zValidator(
    "json",
    z.strictObject({
      expected_revision: revision,
      target_slug: workSlug,
      target_expected_revision: revision,
    }),
  ),
  async (c) => {
    const access = await prepareRoutineAccess(c, "routine:manage")
    const { slug } = c.req.valid("param")
    const { expected_revision, target_slug, target_expected_revision } = c.req.valid("json")
    try {
      const replaced = await new WorkExecutionRepository(access).replaceDefinition(
        slug,
        expected_revision,
        target_slug,
        target_expected_revision,
      )
      if (replaced === null) throw new HTTPException(404)
      return c.json(replaced)
    } catch (error) {
      if (error instanceof WorkExecutionConflict)
        throw new HTTPException(409, { message: error.message })
      throw error
    }
  },
)
