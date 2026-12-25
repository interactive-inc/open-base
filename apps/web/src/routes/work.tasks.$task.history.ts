import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { systemFactory } from "@/api/http/system/system-factory"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireWorkAccess } from "@/api/http/work/require-work-access"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { workItemSchema } from "@/api/http/work/work-item.schema"

/** 一つの作業の版の一頁。 */
const workHistoryResponseSchema = z.strictObject({
  revisions: z.array(workItemSchema).max(50),
  nextRevision: z.number().int().positive().nullable(),
})

// @authorization service - 現在の参加者または管理者に変更不能な作業履歴を開示する
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ task: z.uuid().lowercase() })),
  zValidator(
    "query",
    z
      .object({
        after: z.coerce.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
        limit: z.coerce.number().int().min(1).max(50).default(25),
      })
      .strict(),
  ),
  async (c) => {
    const { authorization, context } = await requireWorkAccess(c, "system:work:read")
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const id = c.req.valid("param").task
    const current = await systemWorkItemRepository.findCurrent(authorization, id)
    if (current instanceof Error) {
      throw new SystemWorkItemHttpError(current)
    }
    if (current === null) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("not_found"))
    }
    const query = c.req.valid("query")
    const revisions = await systemWorkItemRepository.history(authorization, {
      id,
      after: query.after,
      limit: query.limit + 1,
    })
    if (revisions instanceof Error) {
      throw new SystemWorkItemHttpError(revisions)
    }
    const page = revisions.slice(0, query.limit)
    return c.json(
      workHistoryResponseSchema.parse({
        revisions: page,
        nextRevision: revisions.length > query.limit ? (page.at(-1)?.revision ?? null) : null,
      }),
      200,
    )
  },
)
