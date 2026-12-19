import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareRecruitmentActor } from "@/api/http/prepare-recruitment-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { applicationCommandSchema } from "@open-base/core/talent/recruitment/domain/application-command"
import { saveApplication } from "@open-base/core/talent/recruitment/application/save-application"
import { ApplicationRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/application.repository"
import { PostingRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/posting.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と採用の参照権限を検査し、応募が属する求人で選考に関わる人の応募だけを、閲覧を監査に記録してから返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareRecruitmentActor(c, "recruitment:read")
    const query = c.req.valid("query")
    const data = await new ApplicationRepository(actor, actor.employeeId).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と採用の変更権限を検査し、選考に関わる人であることを求人の版と同じバッチで照合する。内定はSystemの承認を確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", applicationCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareRecruitmentActor(c, "recruitment:write")
    const result = await saveApplication(
      {
        applications: new ApplicationRepository(actor, actor.employeeId),
        postings: new PostingRepository(actor),
        accountId: actor.accountId,
        employeeId: actor.employeeId,
        authorize: actor.authorize,
        employeeExists: actor.employeeExists,
      },
      command,
      key.data,
    )
    if (result === "recruitment_selector_required")
      throw new HTTPException(403, { message: result })
    if (result === "recruitment_posting_not_found")
      throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
