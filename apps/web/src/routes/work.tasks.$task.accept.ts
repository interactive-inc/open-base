import { taskAcceptInputSchema } from "@/api/http/work/task-accept-input"
import { AcceptSystemWorkItem } from "@open-base/core/work/task/application/accept-system-work-item"
import { requireWorkAccess } from "@/api/http/work/require-work-access"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { workCommandResponseSchema } from "@/api/http/work/work-command-response.schema"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization service - 担当者が作業を受領する。
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ task: z.uuid().lowercase() })),
  zValidator("json", taskAcceptInputSchema),
  async (c) => {
    const { authorization, context } = await requireWorkAccess(c, "system:work:perform")
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const acceptSystemWorkItem = new AcceptSystemWorkItem(context, {
      systemWorkItemRepository,
    })
    const saved = await acceptSystemWorkItem.execute({
      authorization,
      ...c.req.valid("json"),
      kind: "accept",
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
