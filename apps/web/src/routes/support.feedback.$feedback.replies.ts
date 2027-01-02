import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { feedbackReplyInputSchema } from "@/api/http/support/feedback-reply-input"
import { ReplyToFeedback } from "@open-base/core/feedback/feedback/application/reply-to-feedback"
import { FeedbackNotificationAdapter } from "@open-base/core/feedback/feedback/infrastructure/adapters/feedback-notification.adapter"
import { FeedbackRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback.repository"
import { FeedbackReplyRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-reply.repository"

const params = z.strictObject({ feedback: z.uuid().lowercase() })
const querySchema = z.strictObject({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と報告の参照権限を検査し、自分の報告でなく管理の権限も無ければ無いものとする。読んだ返信の識別子だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("feedback:read")
    const context = withRevisionAccess(c, actor)
    const feedbackRepository = new FeedbackRepository(context)
    const replyRepository = new FeedbackReplyRepository(context)
    const { feedback } = c.req.valid("param")
    const query = c.req.valid("query")
    const reporter = await feedbackRepository.visibleReporter(feedback, {
      accountId: actor.accountId,
      canReadAll: actor.permissionKeys.has("feedback:manage"),
    })
    if (!reporter) {
      throw new HTTPException(404, { message: "feedback_not_found" })
    }
    const data = await replyRepository.list(feedback, query, reporter)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と報告の参照と変更の権限を検査し、自分の報告でなく管理の権限も無ければ無いものとする。形で見分けられる連絡先とURLを拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", feedbackReplyInputSchema),
  async (c) => {
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("feedback:write", "feedback:read")
    const context = withRevisionAccess(c, actor)
    const feedbackRepository = new FeedbackRepository(context)
    const replyRepository = new FeedbackReplyRepository(context)
    const replyToFeedback = new ReplyToFeedback(context, {
      feedbackRepository,
      replyRepository,
    })
    const result = await replyToFeedback.execute({
      ...c.req.valid("json"),
      feedback_id: c.req.valid("param").feedback,
      key: key.data,
      writer: {
        accountId: actor.accountId,
        canReadAll: actor.permissionKeys.has("feedback:manage"),
      },
      prepareNotice: (notice) => new FeedbackNotificationAdapter(context).prepare(notice),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
