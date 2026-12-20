import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import {
  prepareWhistleblowingReporter,
  whistleblowingFailure,
} from "@/api/http/prepare-whistleblowing-actor"
import { whistleblowingFollowUpSchema } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { followUpWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/follow-up-whistleblowing-report"
import { WhistleblowingReportRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import { WhistleblowingReporterMessageRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-reporter-message.repository"
import { WhistleblowingFollowUpLimitAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-follow-up-limit.adapter"

const factory = createFactory<HonoEnv>()

// @authorization public - 確認の番号のハッシュで通報を探して状態と通報者への通知だけを返し、情報を足し、誤った番号は時刻だけを数えて上限で断り、送った人を残さない
export const POST = factory.createHandlers(
  zValidator("json", whistleblowingFollowUpSchema),
  async (c) => {
    const header = c.req.header("idempotency-key")
    const key = header === undefined ? null : z.uuid().safeParse(header)
    if (key !== null && !key.success)
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const reporter = prepareWhistleblowingReporter(c)
    const result = await followUpWhistleblowingReport(
      {
        reports: new WhistleblowingReportRepository(reporter),
        messages: new WhistleblowingReporterMessageRepository(reporter),
        limit: new WhistleblowingFollowUpLimitAdapter(reporter),
      },
      c.req.valid("json"),
      key?.data ?? null,
      reporter.followUp,
    )
    if (typeof result === "string") whistleblowingFailure(result)
    return c.json(result)
  },
)
