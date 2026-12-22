import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireWhistleblowingHandler } from "@/api/http/compliance/require-whistleblowing-handler"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"

const querySchema = z.strictObject({ report: z.uuid().lowercase() })

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけに、受け持つ種類の通報の中身、版、記録、通報者が足した情報を返し、返す前に読んだ識別子と版を通報の監査に残し、残せなければ返さない。暗号化した中身を開けなければ平文を返さず503にする
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const { report } = c.req.valid("query")
    const actor = await requireWhistleblowingHandler(c, "read", report)
    const context = withRevisionAccess(c, actor)
    const whistleblowingReportRevisionRepository = new WhistleblowingReportRevisionRepository(
      context,
    )
    const data = await whistleblowingReportRevisionRepository.read(report, {
      ...actor.handler,
      contents: actor.contents,
    })
    if (!data) {
      throw new HTTPException(404, { message: "whistleblowing_report_not_found" })
    }
    if (data instanceof ApplicationError) {
      throw toHttpException(data)
    }
    return c.json(data)
  },
)
