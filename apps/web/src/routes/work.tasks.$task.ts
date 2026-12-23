import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { systemFactory } from "@/api/http/system/system-factory"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { SystemWorkAuthorizationAdapter } from "@open-base/core/work/task/infrastructure/adapters/system-work-authorization.adapter"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { workItemSchema } from "@/api/http/work/work-item.schema"
import { DeleteSystemWorkItem } from "@open-base/core/work/task/application/delete-system-work-item"

const workItemResponseSchema = z.strictObject({ workItem: workItemSchema })

// @authorization service - 現在の参加者または管理者に作業の最新版を開示する
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ task: z.uuid().lowercase() })),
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
    const workItem = await systemWorkItemRepository.findCurrent(
      authorization,
      context.req.valid("param").task,
    )
    if (workItem instanceof Error) {
      throw new SystemWorkItemHttpError(workItem)
    }
    if (workItem === null) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("not_found"))
    }
    return context.json(workItemResponseSchema.parse({ workItem: workItem }), 200)
  },
)

// @authorization service - 作業に関わる人が、成果を承認していない作業を、読んだ最新の版で全ての版ごと消す。版と承認の有無を削除と同じバッチで照合する
export const DELETE = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ task: z.uuid().lowercase() })),
  zValidator(
    "query",
    z.strictObject({
      expected_revision: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    }),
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
    const deleteSystemWorkItem = new DeleteSystemWorkItem(context, {
      systemWorkItemRepository,
    })
    const deleted = await deleteSystemWorkItem.execute({
      authorization,
      id: context.req.valid("param").task,
      expectedRevision: context.req.valid("query").expected_revision,
    })
    if (deleted instanceof Error) {
      throw new SystemWorkItemHttpError(deleted)
    }
    return context.json(deleted, 200)
  },
)
