import { WhistleblowingReportRevisionValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-report-revision.value"
import { WhistleblowingSubmissionValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-submission.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireWhistleblowingHandler } from "@/api/http/compliance/require-whistleblowing-handler"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"

const querySchema = z.strictObject({
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.enum(WhistleblowingReportRevisionValue.WHISTLEBLOWING_STATUSES).optional(),
  kind: z.enum(WhistleblowingSubmissionValue.WHISTLEBLOWING_KINDS).optional(),
})

// @authorization owner - 権限ではなく受諾した担当者の指定を持つ在籍の人の本人だけに、受け持つ種類の通報の種類、名乗りの有無、受け付けた日、状態だけを返し、通報者、名前、本文、部署、期間では絞らせず、読んだことを通報の監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await requireWhistleblowingHandler(c, "listed")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const whistleblowingReportRevisionRepository = new WhistleblowingReportRevisionRepository(
      context,
    )
    const data = await whistleblowingReportRevisionRepository.list(query, {
      ...actor.handler,
      contents: actor.contents,
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
