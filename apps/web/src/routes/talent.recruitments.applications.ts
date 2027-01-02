import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { recruitmentApplicationInputSchema } from "@/api/http/talent/recruitment-application-input"
import { RecordApplication } from "@open-base/core/recruitment/recruitment/application/record-application"
import { ApplicationRepository } from "@open-base/core/recruitment/recruitment/infrastructure/repositories/application.repository"
import { PostingRepository } from "@open-base/core/recruitment/recruitment/infrastructure/repositories/posting.repository"

// @authorization permission - 在籍と採用の参照権限を検査し、応募が属する求人で選考に関わる人の応募だけを、閲覧を監査に記録してから返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema
      .safeExtend({
        response_due_by: z.iso.date().optional(),
        handover: z.literal("true").optional(),
        handover_due_by: z.iso.date().optional(),
        disclosure_candidate_id: z.uuid().lowercase().optional(),
      })
      .refine(
        (q) =>
          (!q.handover || !q.search) &&
          [
            q.handover,
            q.response_due_by,
            q.handover_due_by,
            q.history,
            q.disclosure_candidate_id,
          ].filter(Boolean).length <= 1 &&
          (!q.disclosure_candidate_id || (!q.search && !q.id)),
      ),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor("recruitment:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const applicationRepository = new ApplicationRepository(context)
    const data = query.disclosure_candidate_id
      ? await applicationRepository.candidateDisclosure(query.disclosure_candidate_id, query)
      : await applicationRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と採用の変更権限を検査し、選考に関わる人であることを求人の版と同じバッチで照合する。内定はSystemの承認を確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", recruitmentApplicationInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("recruitment:write", "recruitment:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const applicationsRepository = new ApplicationRepository(context)
    const postingsRepository = new PostingRepository(context)
    const recordApplication = new RecordApplication(context, {
      applicationsRepository,
      postingsRepository,
    })
    const result = await recordApplication.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      employeeId: actor.employeeId,
      procedure: c.env.RECRUITMENT_OFFER_PROCEDURE,
      erasureProcedure: c.env.RECRUITMENT_ERASURE_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: "application_number" in command.change ? command.change.application_number : null,
        procedure: c.env.RECRUITMENT_OFFER_PROCEDURE,
      }),
      isHandoverEmployeeKnown:
        command.handover !== null && (await c.var.employees.exists(command.handover.employee_id)),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
