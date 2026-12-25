import { taskHandoverAnswerInputSchema } from "@/api/http/work/task-handover-answer-input"
import { DeclineSystemWorkHandover } from "@open-base/core/work/task/application/decline-system-work-handover"
import { requireWorkAccess } from "@/api/http/work/require-work-access"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { workCommandResponseSchema } from "@/api/http/work/work-command-response.schema"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization service - 引き継ぎ先が受領を辞退する。
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ task: z.uuid().lowercase() })),
  requireSystemStepUp,
  zValidator("header", z.object({ "x-system-step-up": z.string().regex(/^[0-9a-f]{64}$/) })),
  zValidator("json", taskHandoverAnswerInputSchema),
  async (c) => {
    const { authorization, context } = await requireWorkAccess(c, "system:work:manage")
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const declineSystemWorkHandover = new DeclineSystemWorkHandover(context, {
      systemWorkItemRepository,
    })
    const saved = await declineSystemWorkHandover.execute({
      authorization,
      ...c.req.valid("json"),
      kind: "decline_handover",
      id: c.req.valid("param").task,
    })
    if (saved instanceof Error) {
      throw new SystemWorkItemHttpError(saved)
    }
    return c.json(
      workCommandResponseSchema.parse({
        workItem: saved.workItem,
        replayed: saved.replayed,
      }),
      saved.replayed ? 200 : 201,
    )
  },
)
