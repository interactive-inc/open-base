import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import {
  prepareWhistleblowingReporter,
  whistleblowingFailure,
} from "@/api/http/prepare-whistleblowing-actor"
import { whistleblowingSubmissionSchema } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { submitWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/submit-whistleblowing-report"
import { WhistleblowingReportRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"

const factory = createFactory<HonoEnv>()

// @authorization public - 匿名でも記名でも受け付け、送った人のアカウント、主体、セッション、IPアドレスを読まず残さず、確認の番号はハッシュだけを残して応答で返す
export const POST = factory.createHandlers(
  zValidator("json", whistleblowingSubmissionSchema),
  async (c) => {
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const reporter = prepareWhistleblowingReporter(c)
    const result = await submitWhistleblowingReport(
      { reports: new WhistleblowingReportRepository(reporter) },
      c.req.valid("json"),
      key.data,
      reporter.intake,
    )
    if (typeof result === "string") whistleblowingFailure(result)
    return c.json(result)
  },
)
