import { WhistleblowingReportRevisionValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-report-revision.value"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import {
  requireWhistleblowingHandler,
  whistleblowingFailure,
} from "@/api/http/whistleblowing-access"
import { ChangeWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/change-whistleblowing-report"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけが受け持つ種類の通報の状態の版を足し、読んだ版を同じバッチで確かめ、識別子と版を通報の監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", WhistleblowingReportRevisionValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const handler = await requireWhistleblowingHandler(c, "revised", command.id)
    const reportsRepository = new WhistleblowingReportRevisionRepository(c)
    const changeWhistleblowingReport = new ChangeWhistleblowingReport(c, {
      access: handler,
      reportsRepository,
    })
    const result = await changeWhistleblowingReport.execute({
      ...command,
      key: key.data,
      context: handler,
    })
    if (typeof result === "string") whistleblowingFailure(result)
    return c.json(result)
  },
)
