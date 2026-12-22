import { SystemWorkChangeValue } from "@open-base/core/work/task/domain/values/work/system-work-change.value"
import { RequestSystemWorkHandover } from "@open-base/core/work/task/application/work/request-system-work-handover"
import { SystemWorkAuthorizationAdapter } from "@open-base/core/work/task/infrastructure/adapters/work/system-work-authorization.adapter"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/work/system-work-item.repository"
import { systemWorkCommandResponseSchema } from "@/lib/task/http/work-item-response-schemas"
import { SystemWorkItemHttpError } from "@/lib/task/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization service - 受領が必要な責任の引き継ぎを依頼する。
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ task: z.uuid() })),
  requireSystemStepUp,
  zValidator("header", z.object({ "x-system-step-up": z.string().regex(/^[0-9a-f]{64}$/) })),
  zValidator(
    "json",
    SystemWorkChangeValue.requestSystemWorkHandoverSchema.omit({ kind: true, id: true }),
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
    if (authorization instanceof Error) {
      throw new SystemWorkItemHttpError(authorization)
    }
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const requestSystemWorkHandover = new RequestSystemWorkHandover(context, {
      systemWorkItemRepository,
      systemWorkAuthorizationAdapter,
    })
    const saved = await requestSystemWorkHandover.execute({
      authorization,
      ...context.req.valid("json"),
      kind: "request_handover",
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
