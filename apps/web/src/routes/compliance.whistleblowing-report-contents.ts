import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import {
  prepareWhistleblowingHandler,
  whistleblowingContentUnavailable,
} from "@/api/http/prepare-whistleblowing-actor"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({ report: z.uuid().lowercase() })

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけに、受け持つ種類の通報の中身、版、記録、通報者が足した情報を返し、返す前に読んだ識別子と版を通報の監査に残し、残せなければ返さない。暗号化した中身を開けなければ平文を返さず503にする
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const { report } = c.req.valid("query")
    const handler = await prepareWhistleblowingHandler(c, "read", report)
    const data = await new WhistleblowingReportRevisionRepository(handler).read(report)
    if (!data) throw new HTTPException(404, { message: "whistleblowing_report_not_found" })
    if (data instanceof Error) whistleblowingContentUnavailable()
    return c.json(data)
  },
)
