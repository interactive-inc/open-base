import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareWhistleblowingHandler } from "@/api/http/prepare-whistleblowing-actor"
import {
  WHISTLEBLOWING_KINDS,
  WHISTLEBLOWING_STATUSES,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.enum(WHISTLEBLOWING_STATUSES).optional(),
  kind: z.enum(WHISTLEBLOWING_KINDS).optional(),
})

// @authorization owner - 権限ではなく受諾した担当者の指定を持つ在籍の人の本人だけに、受け持つ種類の通報の種類、名乗りの有無、受け付けた日、状態だけを返し、通報者、名前、本文、部署、期間では絞らせず、読んだことを通報の監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const handler = await prepareWhistleblowingHandler(c, "listed")
    const query = c.req.valid("query")
    const data = await new WhistleblowingReportRevisionRepository(handler).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
