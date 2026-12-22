import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { WhistleblowingDesignationReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-designation-read.adapter"
import { WhistleblowingExclusionValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-exclusion.value"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireWhistleblowingHandler } from "@/api/http/compliance/require-whistleblowing-handler"
import { RecordWhistleblowingExclusion } from "@open-base/core/compliance/whistleblowing/application/record-whistleblowing-exclusion"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { WhistleblowingExclusionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-exclusion.repository"

const querySchema = z.strictObject({ report: z.uuid().lowercase() })

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人で、その通報から外されていない人だけに、受け持つ種類の通報から担当者を外した記録の版を返し、読んだ識別子と版を通報の監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const { report } = c.req.valid("query")
    const handler = await requireWhistleblowingHandler(c, "exclusions_listed", report)
    const whistleblowingReportRevisionRepository = new WhistleblowingReportRevisionRepository(c)
    const state = await whistleblowingReportRevisionRepository.readState(report, handler)
    if (state instanceof ApplicationError) {
      throw toHttpException(state)
    }
    if (!state) {
      throw new HTTPException(404, { message: "whistleblowing_report_not_found" })
    }
    const whistleblowingExclusionRepository = new WhistleblowingExclusionRepository(c)
    const data = await whistleblowingExclusionRepository.list(report, handler)
    if (data instanceof ApplicationError) {
      throw toHttpException(data)
    }
    return c.json({ data })
  },
)

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人で、その通報から外されていない人だけが、自分を外すと申し出るか指定を持つほかの従業員を外し、ほかの担当者が記録した除外だけを外された本人でない人が取り消し、外した人、外された人、時刻を識別子だけで通報の監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", WhistleblowingExclusionValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const handler = await requireWhistleblowingHandler(
      c,
      command.status === "excluded" ? "excluded" : "exclusion_lifted",
      command.report_id,
    )
    const reportsRepository = new WhistleblowingReportRevisionRepository(c)
    const exclusionsRepository = new WhistleblowingExclusionRepository(c)
    const designationReadAdapter = new WhistleblowingDesignationReadAdapter(c)
    const recordWhistleblowingExclusion = new RecordWhistleblowingExclusion(c, {
      access: handler,
      reportsRepository,
      exclusionsRepository,
      actorEmployeeId: handler.employeeId,
      decidedByHuman: handler.decidedByHuman,
      designationReadAdapter,
    })
    const result = await recordWhistleblowingExclusion.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
