import { AcceptSystemWorkItem } from "@open-base/core/work/task/application/work/accept-system-work-item"
import { acceptSystemWorkItemSchema } from "@open-base/core/work/task/domain/schemas/work/system-work-item.schema"
import { prepareSystemWorkContext } from "@/lib/task/work/prepare-system-work-context"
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
  zValidator("json", acceptSystemWorkItemSchema.omit({ kind: true, id: true })),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const prepared = await prepareSystemWorkContext(context, {
      permission: "system:work:perform",
      requiresStepUp: false,
    })
    if (prepared instanceof Error) throw new SystemWorkItemHttpError(prepared)
    const saved = await new AcceptSystemWorkItem(prepared).execute({
      ...context.req.valid("json"),
      kind: "accept",
      id: context.req.valid("param").task,
    })
    if (saved instanceof Error) throw new SystemWorkItemHttpError(saved)
    return context.json(
      systemWorkCommandResponseSchema.parse({
        workItem: saved.workItem.snapshot,
        replayed: saved.replayed,
      }),
      saved.replayed ? 200 : 201,
    )
  },
)
