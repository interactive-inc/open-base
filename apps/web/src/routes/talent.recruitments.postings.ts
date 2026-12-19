import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareRecruitmentActor } from "@/api/http/prepare-recruitment-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { postingCommandSchema } from "@open-base/core/talent/recruitment/domain/posting-command"
import { savePosting } from "@open-base/core/talent/recruitment/application/save-posting"
import { PostingRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/posting.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と採用の参照権限を検査する。求人は候補者の個人情報を持たない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareRecruitmentActor(c, "recruitment:read")
    const query = c.req.valid("query")
    const data = await new PostingRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と採用の変更権限を検査し、変える人が前後の版で選考に関わる人であることを確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", postingCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareRecruitmentActor(c, "recruitment:write")
    const result = await savePosting(
      {
        repository: new PostingRepository(actor),
        employeeId: actor.employeeId,
        active: actor.active,
      },
      command,
      key.data,
    )
    if (result === "recruitment_selector_required")
      throw new HTTPException(403, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
