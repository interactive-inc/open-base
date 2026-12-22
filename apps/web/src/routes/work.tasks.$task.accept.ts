import { SystemWorkChangeValue } from "@open-base/core/work/task/domain/values/work/system-work-change.value"
import { AcceptSystemWorkItem } from "@open-base/core/work/task/application/work/accept-system-work-item"
import { SystemWorkAuthorizationAdapter } from "@open-base/core/work/task/infrastructure/adapters/work/system-work-authorization.adapter"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/work/system-work-item.repository"
import { systemWorkCommandResponseSchema } from "@/lib/task/http/work-item-response-schemas"
import { SystemWorkItemHttpError } from "@/lib/task/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization service - 担当者が作業を受領する。
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ task: z.uuid() })),
  zValidator(
    "json",
    SystemWorkChangeValue.acceptSystemWorkItemSchema.omit({ kind: true, id: true }),
  ),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const systemWorkAuthorizationAdapter = new SystemWorkAuthorizationAdapter(context)
    const authorization = await systemWorkAuthorizationAdapter.authorize(
      context.var.bearerReadAuthentication,
      {
        permission: "system:work:perform",
        stepUpToken: null,
      },
    )
    if (authorization instanceof Error) {
      throw new SystemWorkItemHttpError(authorization)
    }
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const acceptSystemWorkItem = new AcceptSystemWorkItem(context, {
      authorization,
      systemWorkItemRepository,
      systemWorkAuthorizationAdapter,
    })
    const saved = await acceptSystemWorkItem.execute({
      ...context.req.valid("json"),
      kind: "accept",
      id: context.req.valid("param").task,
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
