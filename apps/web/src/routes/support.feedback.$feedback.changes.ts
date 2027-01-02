import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { feedbackChangeInputSchema } from "@/api/http/support/feedback-change-input"
import { ChangeFeedback } from "@open-base/core/feedback/feedback/application/change-feedback"
import { FeedbackNotificationAdapter } from "@open-base/core/feedback/feedback/infrastructure/adapters/feedback-notification.adapter"
import { FeedbackRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback.repository"
import { FeedbackLabelRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-label.repository"

const params = z.strictObject({ feedback: z.uuid().lowercase() })

// @authorization permission - 在籍と報告の管理の権限を検査し、読んだ最新の版で状態、種類、ラベルを替える。替えたことを識別子と版だけで監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", feedbackChangeInputSchema),
  async (c) => {
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "feedback:manage",
      "feedback:write",
      "feedback:read",
    )
    const context = withRevisionAccess(c, actor)
    const feedbackRepository = new FeedbackRepository(context)
    const labelRepository = new FeedbackLabelRepository(context)
    const changeFeedback = new ChangeFeedback(context, {
      feedbackRepository,
      labelRepository,
    })
    const result = await changeFeedback.execute({
      ...c.req.valid("json"),
      id: c.req.valid("param").feedback,
      key: key.data,
      prepareNotice: (notice) => new FeedbackNotificationAdapter(context).prepare(notice),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
