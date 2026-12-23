import { taskCreateInputSchema } from "@/api/http/work/task-create-input"
import { z } from "zod"
import { CreateSystemWorkItem } from "@open-base/core/work/task/application/create-system-work-item"
import { SystemWorkAuthorizationAdapter } from "@open-base/core/work/task/infrastructure/adapters/system-work-authorization.adapter"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { workCommandResponseSchema } from "@/api/http/work/work-command-response.schema"
import { workItemSchema } from "@/api/http/work/work-item.schema"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"

/** 作業の一覧の一頁。続きがあれば、最後の作業の番号を nextCursor で返す。 */
const workListResponseSchema = z.strictObject({
  workItems: z.array(workItemSchema).max(50),
  nextCursor: z.uuid().lowercase().nullable(),
})

// @authorization service - 作業の依頼と責任者を記録する。
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("json", taskCreateInputSchema),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const systemWorkAuthorizationAdapter = new SystemWorkAuthorizationAdapter(context)
    const authorization = await systemWorkAuthorizationAdapter.authorize(
      context.var.bearerReadAuthentication,
      {
        permission: "system:work:create",
        stepUpToken: null,
      },
    )
    if (authorization instanceof Error) {
      throw new SystemWorkItemHttpError(authorization)
    }
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const createSystemWorkItem = new CreateSystemWorkItem(context, {
      systemWorkItemRepository,
      systemWorkAuthorizationAdapter,
    })
    const saved = await createSystemWorkItem.execute({
      authorization,
      ...context.req.valid("json"),
      kind: "create",
    })
    if (saved instanceof Error) {
      throw new SystemWorkItemHttpError(saved)
    }
    return context.json(
      workCommandResponseSchema.parse({
        workItem: saved.workItem,
        replayed: saved.replayed,
      }),
      saved.replayed ? 200 : 201,
    )
  },
)

// @authorization service - 現在の参加者または管理者に作業一覧を限定する
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "query",
    z
      .object({
        after: z.uuid().lowercase().optional(),
        limit: z.coerce.number().int().min(1).max(50).default(25),
      })
      .strict(),
  ),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const systemWorkAuthorizationAdapter = new SystemWorkAuthorizationAdapter(context)
    const authorization = await systemWorkAuthorizationAdapter.authorize(
      context.var.bearerReadAuthentication,
      {
        permission: "system:work:read",
        stepUpToken: null,
      },
    )
    if (authorization instanceof Error) {
      throw new SystemWorkItemHttpError(authorization)
    }
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const query = context.req.valid("query")
    const workItems = await systemWorkItemRepository.list(authorization, {
      after: query.after ?? null,
      limit: query.limit + 1,
    })
    if (workItems instanceof Error) {
      throw new SystemWorkItemHttpError(workItems)
    }
    const page = workItems.slice(0, query.limit)
    return context.json(
      workListResponseSchema.parse({
        workItems: page,
        nextCursor: workItems.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      }),
      200,
    )
  },
)
