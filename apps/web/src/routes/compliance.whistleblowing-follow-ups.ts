import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { whistleblowingFollowUpRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-follow-up-rules"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { anonymousReporter } from "@/api/http/compliance/anonymous-reporter"
import { FollowUpWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/follow-up-whistleblowing-report"
import { WhistleblowingReportRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import { WhistleblowingReporterMessageRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-reporter-message.repository"
import { WhistleblowingFollowUpLimitAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-follow-up-limit.adapter"

// @authorization public - 確認の番号のハッシュで通報を探して状態と通報者への通知だけを返し、情報を足し、誤った番号は時刻だけを数えて上限で断り、送った人を残さない
export const POST = factory.createHandlers(
  zValidator("json", whistleblowingFollowUpRules.schema),
  async (c) => {
    const header = c.req.header("idempotency-key")
    const key = header === undefined ? null : z.uuid().lowercase().safeParse(header)
    if (key !== null && !key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const reporter = anonymousReporter(c)
    const eventsRepository = new WhistleblowingAccessEventRepository(c)
    const reportsRepository = new WhistleblowingReportRepository(c)
    const messagesRepository = new WhistleblowingReporterMessageRepository(c)
    const whistleblowingFollowUpLimitAdapter = new WhistleblowingFollowUpLimitAdapter(c)
    const followUpWhistleblowingReport = new FollowUpWhistleblowingReport(c, {
      sealer: reporter.contents,
      reportsRepository,
      messagesRepository,
      whistleblowingFollowUpLimitAdapter,
      eventsRepository,
      today: reporter.today,
      nowMs: reporter.nowMs,
    })
    const result = await followUpWhistleblowingReport.execute({
      ...c.req.valid("json"),
      key: key?.data ?? null,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
