import { SystemWorkChangeValue } from "@open-base/core/work/task/domain/values/work/system-work-change.value"
import { z } from "zod"
import { CreateSystemWorkItem } from "@open-base/core/work/task/application/work/create-system-work-item"
import { SystemWorkAuthorizationAdapter } from "@open-base/core/work/task/infrastructure/adapters/work/system-work-authorization.adapter"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/work/system-work-item.repository"
import {
  systemWorkCommandResponseSchema,
  systemWorkListResponseSchema,
} from "@/lib/task/http/work-item-response-schemas"
import { SystemWorkItemHttpError } from "@/lib/task/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"

// @authorization service - 作業の依頼と責任者を記録する。
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("json", SystemWorkChangeValue.createSystemWorkItemSchema.omit({ kind: true })),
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
      authorization,
      systemWorkItemRepository,
      systemWorkAuthorizationAdapter,
    })
    const saved = await createSystemWorkItem.execute({
      ...context.req.valid("json"),
      kind: "create",
    })
    if (saved instanceof Error) {
      throw new SystemWorkItemHttpError(saved)
    }
    return context.json(
      systemWorkCommandResponseSchema.parse({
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
        after: z.uuid().optional(),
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
      systemWorkListResponseSchema.parse({
        workItems: page,
        nextCursor: workItems.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      }),
      200,
    )
  },
)
