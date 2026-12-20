import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import {
  prepareWhistleblowingExclusion,
  prepareWhistleblowingHandler,
  whistleblowingContentUnavailable,
  whistleblowingFailure,
} from "@/api/http/prepare-whistleblowing-actor"
import { whistleblowingExclusionSchema } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { saveWhistleblowingExclusion } from "@open-base/core/compliance/whistleblowing/application/save-whistleblowing-exclusion"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { WhistleblowingExclusionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-exclusion.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({ report: z.uuid().lowercase() })

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人で、その通報から外されていない人だけに、受け持つ種類の通報から担当者を外した記録の版を返し、読んだ識別子と版を通報の監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const { report } = c.req.valid("query")
    const handler = await prepareWhistleblowingHandler(c, "exclusions_listed", report)
    const state = await new WhistleblowingReportRevisionRepository(handler).readState(report)
    if (state instanceof Error) whistleblowingContentUnavailable()
    if (!state) throw new HTTPException(404, { message: "whistleblowing_report_not_found" })
    const data = await new WhistleblowingExclusionRepository(handler).list(report)
    if (data instanceof Error) whistleblowingContentUnavailable()
    return c.json({ data })
  },
)

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人で、その通報から外されていない人だけが、自分を外すと申し出るか指定を持つほかの従業員を外し、ほかの担当者が記録した除外だけを外された本人でない人が取り消し、外した人、外された人、時刻を識別子だけで通報の監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", whistleblowingExclusionSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const handler = await prepareWhistleblowingHandler(
      c,
      command.status === "excluded" ? "excluded" : "exclusion_lifted",
      command.report_id,
    )
    const result = await saveWhistleblowingExclusion(
      {
        reports: new WhistleblowingReportRevisionRepository(handler),
        exclusions: new WhistleblowingExclusionRepository(handler),
      },
      command,
      key.data,
      prepareWhistleblowingExclusion(handler),
    )
    if (typeof result === "string") whistleblowingFailure(result)
    return c.json(result)
  },
)
