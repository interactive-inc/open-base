import { readRequestSubmission } from "@/api/http/read-request-submission"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { recruitmentErasureInputSchema } from "@/api/http/talent/recruitment-erasure-input"
import { EraseCandidate } from "@open-base/core/recruitment/recruitment/application/erase-candidate"
import { CandidateErasureRepository } from "@open-base/core/recruitment/recruitment/infrastructure/repositories/candidate-erasure.repository"

// @authorization permission - 在籍と消去の権限を検査し、選考を終えた候補者の識別子と期限だけを、閲覧を監査に記録してから返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    z.strictObject({
      due_by: z.iso.date().optional(),
      offset: z.coerce.number().int().min(0).default(0),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor("recruitment:erase")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const candidateErasureRepository = new CandidateErasureRepository(context)
    const data = await candidateErasureRepository.listDue(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と消去の権限を検査し、全ての応募が選考を終えたことと期限を、消去と同じバッチで照合する。応募書類があれば人の消去権限と申請の承認を求め、鍵も同時に破棄する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", recruitmentErasureInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const documents = Boolean(command.prepare_approval || command.application_number)
    if (documents && c.var.session === null) {
      throw new HTTPException(403, { message: "human_session_required" })
    }
    const actor = await c.var.requireEmployedActor(
      "recruitment:erase",
      ...(documents ? ["personal_data:erase"] : []),
    )
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const candidateErasureRepository = new CandidateErasureRepository(context)
    const eraseCandidate = new EraseCandidate(context, {
      candidateErasureRepository,
    })
    const result = await eraseCandidate.execute({
      ...command,
      key: key.data,
      today,
      accountId: documents ? actor.accountId : undefined,
      procedure: c.env.RECRUITMENT_ERASURE_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: command.application_number ?? null,
        procedure: c.env.RECRUITMENT_ERASURE_PROCEDURE,
      }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
