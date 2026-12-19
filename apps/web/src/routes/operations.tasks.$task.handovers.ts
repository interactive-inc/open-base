import { RequestSystemWorkHandover } from "@/contexts/operations/tasks/application/work/request-system-work-handover"
import { requestSystemWorkHandoverSchema } from "@/contexts/operations/tasks/domain/schemas/work/system-work-item.schema"
import { prepareSystemWorkContext } from "@/lib/tasks/work/prepare-system-work-context"
import { systemWorkCommandResponseSchema } from "@/lib/tasks/http/work-item-response-schemas"
import { SystemWorkItemHttpError } from "@/lib/tasks/errors"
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
  zValidator("json", requestSystemWorkHandoverSchema.omit({ kind: true, id: true })),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const prepared = await prepareSystemWorkContext(context, {
      permission: "system:work:manage",
      requiresStepUp: true,
    })
    if (prepared instanceof Error) throw new SystemWorkItemHttpError(prepared)
    const saved = await new RequestSystemWorkHandover(prepared).execute({
      ...context.req.valid("json"),
      kind: "request_handover",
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
