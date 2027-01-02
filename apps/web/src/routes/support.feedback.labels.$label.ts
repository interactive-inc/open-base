import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteFeedbackLabel } from "@open-base/core/feedback/feedback/application/delete-feedback-label"
import { FeedbackLabelRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-label.repository"

const params = z.strictObject({ label: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と報告の管理の権限を検査し、読んだ最新の版でラベルを消す。付けていた報告は残し、消したことを監査に残す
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
    const labelRepository = new FeedbackLabelRepository(context)
    const deleteFeedbackLabel = new DeleteFeedbackLabel(context, {
      labelRepository,
    })
    const result = await deleteFeedbackLabel.execute({
      id: c.req.valid("param").label,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
