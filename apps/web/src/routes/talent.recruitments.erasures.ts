import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ErasureChangeValue } from "@open-base/core/talent/recruitment/domain/values/erasure-change.value"
import { EraseCandidate } from "@open-base/core/talent/recruitment/application/erase-candidate"
import { CandidateErasureRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/candidate-erasure.repository"

// @authorization permission - 在籍と消去の権限を検査し、選考を終えた候補者の識別子と期限だけを、閲覧を監査に記録してから返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    z.strictObject({
      due_by: z.iso.date().optional(),
      offset: z.coerce.number().int().min(0).max(100000).default(0),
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

// @authorization permission - 在籍と消去の権限を検査し、全ての応募が選考を終えたことと期限を、消去と同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", ErasureChangeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("recruitment:erase")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const candidateErasureRepository = new CandidateErasureRepository(context)
    const eraseCandidate = new EraseCandidate(context, {
      candidateErasureRepository,
      today: today,
    })
    const result = await eraseCandidate.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
