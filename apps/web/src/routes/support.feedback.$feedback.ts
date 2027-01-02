import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteFeedback } from "@open-base/core/feedback/feedback/application/delete-feedback"
import { FeedbackRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback.repository"

const params = z.strictObject({ feedback: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と報告の管理の権限を検査し、読んだ最新の版で報告を全ての版と返信ごと消す。消したことを識別子と版だけで監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "feedback:manage",
      "feedback:write",
      "feedback:read",
    )
    const context = withRevisionAccess(c, actor)
    const feedbackRepository = new FeedbackRepository(context)
    const deleteFeedback = new DeleteFeedback(context, {
      feedbackRepository,
    })
    const result = await deleteFeedback.execute({
      id: c.req.valid("param").feedback,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
