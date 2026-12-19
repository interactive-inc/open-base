import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareRecruitmentActor } from "@/api/http/prepare-recruitment-actor"
import { erasureCommandSchema } from "@open-base/core/talent/recruitment/domain/erasure-command"
import { eraseCandidate } from "@open-base/core/talent/recruitment/application/erase-candidate"
import { CandidateErasureRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/candidate-erasure.repository"

const factory = createFactory<HonoEnv>()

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
    const actor = await prepareRecruitmentActor(c, "recruitment:erase")
    const query = c.req.valid("query")
    const data = await new CandidateErasureRepository(actor).listDue(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と消去の権限を検査し、全ての応募が選考を終えたことと期限を、消去と同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", erasureCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareRecruitmentActor(c, "recruitment:erase")
    const result = await eraseCandidate(
      { repository: new CandidateErasureRepository(actor), today: actor.today },
      command,
      key.data,
    )
    if (result === "recruitment_candidate_not_found")
      throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
