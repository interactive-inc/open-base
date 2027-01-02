import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { feedbackLabelInputSchema } from "@/api/http/support/feedback-label-input"
import { RecordFeedbackLabel } from "@open-base/core/feedback/feedback/application/record-feedback-label"
import { FeedbackLabelRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-label.repository"

const querySchema = z.strictObject({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(100),
})

// @authorization permission - 在籍と報告の参照権限を検査し、今あるラベルを返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("feedback:read")
    const labelRepository = new FeedbackLabelRepository(withRevisionAccess(c, actor))
    const query = c.req.valid("query")
    const data = await labelRepository.list({
      ...query,
      history: false,
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と報告の管理の権限を検査し、ラベルを作るか名前を変える。ほかのラベルと同じ名前を拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", feedbackLabelInputSchema),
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
    const labelRepository = new FeedbackLabelRepository(context)
    const recordFeedbackLabel = new RecordFeedbackLabel(context, {
      labelRepository,
    })
    const result = await recordFeedbackLabel.execute({ ...c.req.valid("json"), key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
