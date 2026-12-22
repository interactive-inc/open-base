import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { SystemWorkAuthorizationAdapter } from "@open-base/core/work/task/infrastructure/adapters/work/system-work-authorization.adapter"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/work/system-work-item.repository"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemWorkItemHttpError } from "@/lib/task/errors"
import { systemWorkItemResponseSchema } from "@/lib/task/http/work-item-response-schemas"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { DeleteSystemWorkItem } from "@open-base/core/work/task/application/work/delete-system-work-item"

// @authorization service - 現在の参加者または管理者に作業の最新版を開示する
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ task: z.uuid() })),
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
    if (authorization instanceof Error) throw new SystemWorkItemHttpError(authorization)
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const workItem = await systemWorkItemRepository.findCurrent(
      authorization,
      context.req.valid("param").task,
    )
    if (workItem instanceof Error) throw new SystemWorkItemHttpError(workItem)
    if (workItem === null) throw new SystemWorkItemHttpError(new SystemWorkItemError("not_found"))
    return context.json(systemWorkItemResponseSchema.parse({ workItem: workItem }), 200)
  },
)

// @authorization service - 責任者が、成果を承認していない作業を、直前の再認証を受けて読んだ最新の版で全ての版ごと消す。版と承認の有無を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ task: z.uuid() })),
  requireSystemStepUp,
  zValidator("header", z.object({ "x-system-step-up": z.string().regex(/^[0-9a-f]{64}$/) })),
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
        permission: "system:work:manage",
        stepUpToken: context.req.header("x-system-step-up") ?? "",
      },
    )
    if (authorization instanceof Error) throw new SystemWorkItemHttpError(authorization)
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const deleteSystemWorkItem = new DeleteSystemWorkItem(context, {
      authorization,
      systemWorkItemRepository,
    })
    const deleted = await deleteSystemWorkItem.execute({
      id: context.req.valid("param").task,
      expectedRevision: context.req.valid("query").expected_revision,
    })
    if (deleted instanceof Error) throw new SystemWorkItemHttpError(deleted)
    return context.json(deleted, 200)
  },
)
