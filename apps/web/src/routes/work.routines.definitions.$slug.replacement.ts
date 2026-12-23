import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireRoutinePermission } from "@/api/http/work/require-routine-permission"
import { WorkExecutionRepository } from "@open-base/core/work/routine/infrastructure/repositories/work.repository"

const workSlug = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

const revision = z.number().int().positive().max(2147483647)

// @authorization permission - 人の管理権限を要求し、定義の実行履歴を全て別の利用中の定義の最新の版へ移してから定義を消す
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
  requireRoutinePermission("routine:manage"),
  async (c) => {
    const access = c.var.routineAccess
    const slug = c.req.valid("param").slug
    const replacement = c.req.valid("json")
    const workExecutionRepository = new WorkExecutionRepository(c)
    const replaced = await workExecutionRepository.replaceDefinition({
      access,
      slug,
      ...replacement,
    })
    if (replaced instanceof ApplicationError) {
      throw toHttpException(replaced)
    }
    if (replaced === null) {
      throw new HTTPException(404)
    }
    return c.json(replaced)
  },
)
