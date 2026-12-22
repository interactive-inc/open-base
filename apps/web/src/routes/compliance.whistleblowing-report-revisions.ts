import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { WhistleblowingReportRevisionValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-report-revision.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireWhistleblowingHandler } from "@/api/http/compliance/require-whistleblowing-handler"
import { ChangeWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/change-whistleblowing-report"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけが受け持つ種類の通報の状態の版を足し、読んだ版を同じバッチで確かめ、識別子と版を通報の監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", WhistleblowingReportRevisionValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await requireWhistleblowingHandler(c, "revised", command.id)
    const context = withRevisionAccess(c, actor)
    const reportsRepository = new WhistleblowingReportRevisionRepository(context)
    const changeWhistleblowingReport = new ChangeWhistleblowingReport(context, {
      contents: actor.contents,
      reportsRepository,
    })
    const result = await changeWhistleblowingReport.execute({
      ...command,
      key: key.data,
      handler: actor.handler,
      decidedByHuman: actor.decidedByHuman,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
