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

// @authorization permission - 人の管理権限を要求し、実行履歴のない定義を消す。with_runs を指定したときだけ実行履歴ごと消す
export const DELETE = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.strictObject({ slug: workSlug })),
  zValidator(
    "query",
    z.strictObject({
      expected_revision: z.coerce.number().int().positive().max(2147483647),
      with_runs: z.enum(["true", "false"]).optional(),
    }),
  ),
  requireRoutinePermission("routine:manage"),
  async (c) => {
    const access = c.var.routineAccess
    const slug = c.req.valid("param").slug
    const query = c.req.valid("query")
    const workExecutionRepository = new WorkExecutionRepository(c)
    const deleted = await workExecutionRepository.deleteDefinition(
      access,
      slug,
      query.expected_revision,
      query.with_runs === "true",
    )
    if (deleted instanceof ApplicationError) {
      throw toHttpException(deleted)
    }
    if (deleted === null) {
      throw new HTTPException(404)
    }
    return c.json(deleted)
  },
)
