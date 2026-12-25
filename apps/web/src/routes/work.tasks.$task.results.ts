import { taskResultInputSchema } from "@/api/http/work/task-result-input"
import { SubmitSystemWorkResult } from "@open-base/core/work/task/application/submit-system-work-result"
import { requireWorkAccess } from "@/api/http/work/require-work-access"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { workCommandResponseSchema } from "@/api/http/work/work-command-response.schema"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization service - 担当者が確認対象の成果を提出する。
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ task: z.uuid().lowercase() })),
  zValidator("json", taskResultInputSchema),
  async (c) => {
    const { authorization, context } = await requireWorkAccess(c, "system:work:perform")
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const submitSystemWorkResult = new SubmitSystemWorkResult(context, {
      systemWorkItemRepository,
    })
    const saved = await submitSystemWorkResult.execute({
      authorization,
      ...c.req.valid("json"),
      kind: "submit",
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
