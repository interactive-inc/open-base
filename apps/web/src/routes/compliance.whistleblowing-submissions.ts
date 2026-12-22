import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { WhistleblowingSubmissionValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-submission.value"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { anonymousReporter } from "@/api/http/compliance/anonymous-reporter"
import { SubmitWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/submit-whistleblowing-report"
import { WhistleblowingReportRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"

// @authorization public - 匿名でも記名でも受け付け、送った人のアカウント、主体、セッション、IPアドレスを読まず残さず、確認の番号はハッシュだけを残して応答で返す
export const POST = factory.createHandlers(
  zValidator("json", WhistleblowingSubmissionValue.schema),
  async (c) => {
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const reporter = anonymousReporter(c)
    const eventsRepository = new WhistleblowingAccessEventRepository(c)
    const reportsRepository = new WhistleblowingReportRepository(c)
    const submitWhistleblowingReport = new SubmitWhistleblowingReport(c, {
      sealer: reporter.contents,
      reportsRepository,
      eventsRepository,
      today: reporter.today,
      newId: c.var.uuid,
      random: (length) => crypto.getRandomValues(new Uint8Array(length)),
    })
    const result = await submitWhistleblowingReport.execute({
      ...c.req.valid("json"),
      key: key.data,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
