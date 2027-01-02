import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { feedbackReportInputSchema } from "@/api/http/support/feedback-report-input"
import { ReportFeedback } from "@open-base/core/feedback/feedback/application/report-feedback"
import { FeedbackRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback.repository"
import { FeedbackLabelRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-label.repository"

const querySchema = catalogQuerySchema.safeExtend({
  type: z.enum(["bug", "request", "question"]).optional(),
  status: z.enum(["open", "closed"]).optional(),
  label_id: z.uuid().lowercase().optional(),
})

// @authorization permission - 在籍と報告の参照権限を検査し、管理の権限が無ければ自分の報告だけを返す。読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("feedback:read")
    const feedbackRepository = new FeedbackRepository(withRevisionAccess(c, actor))
    const query = c.req.valid("query")
    const data = await feedbackRepository.list({
      ...query,
      reporterAccountId: actor.permissionKeys.has("feedback:manage") ? null : actor.accountId,
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と報告の参照と変更の権限を検査し、報告した人を要求の主体に固定する。形で見分けられる連絡先とURLを拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", feedbackReportInputSchema),
  async (c) => {
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("feedback:write", "feedback:read")
    const context = withRevisionAccess(c, actor)
    const feedbackRepository = new FeedbackRepository(context)
    const labelRepository = new FeedbackLabelRepository(context)
    const reportFeedback = new ReportFeedback(context, {
      feedbackRepository,
      labelRepository,
    })
    const result = await reportFeedback.execute({
      ...c.req.valid("json"),
      key: key.data,
      reporterAccountId: actor.accountId,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
