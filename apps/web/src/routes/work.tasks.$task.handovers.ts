import { taskHandoverRequestInputSchema } from "@/api/http/work/task-handover-request-input"
import { RequestSystemWorkHandover } from "@open-base/core/work/task/application/request-system-work-handover"
import { SystemWorkAuthorizationAdapter } from "@open-base/core/work/task/infrastructure/adapters/system-work-authorization.adapter"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { workCommandResponseSchema } from "@/api/http/work/work-command-response.schema"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization service - 受領が必要な責任の引き継ぎを依頼する。
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ task: z.uuid().lowercase() })),
  requireSystemStepUp,
  zValidator("header", z.object({ "x-system-step-up": z.string().regex(/^[0-9a-f]{64}$/) })),
  zValidator("json", taskHandoverRequestInputSchema),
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
      workCommandResponseSchema.parse({
        workItem: saved.workItem,
        replayed: saved.replayed,
      }),
      saved.replayed ? 200 : 201,
    )
  },
)
