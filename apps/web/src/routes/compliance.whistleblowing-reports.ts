import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireWhistleblowingHandler } from "@/api/http/compliance/require-whistleblowing-handler"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"

const querySchema = z.strictObject({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.enum(["received", "investigating", "closed"]).optional(),
  kind: z
    .enum([
      "public_interest",
      "power_harassment",
      "sexual_harassment",
      "maternity_harassment",
      "customer_harassment",
      "other",
    ])
    .optional(),
})

// @authorization owner - 権限ではなく受諾した担当者の指定を持つ在籍の人の本人だけに、受け持つ種類の通報の種類、名乗りの有無、受け付けた日、状態だけを返し、通報者、名前、本文、部署、期間では絞らせず、読んだことを通報の監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await requireWhistleblowingHandler(c, "listed")
    const days = z
      .string()
      .regex(/^[1-9][0-9]{0,4}$/u)
      .transform(Number)
      .optional()
      .safeParse(c.env.WHISTLEBLOWING_RETENTION_REVIEW_DAYS)
    if (!days.success) {
      throw new HTTPException(503, { message: "whistleblowing_retention_configuration_invalid" })
    }
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const whistleblowingReportRevisionRepository = new WhistleblowingReportRevisionRepository(
      context,
    )
    const data = await whistleblowingReportRevisionRepository.list(
      query,
      {
        ...actor.handler,
        contents: actor.contents,
      },
      days.data === undefined
        ? undefined
        : { days: days.data, businessDateOf: c.var.businessDateOf },
    )
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
