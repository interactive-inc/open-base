import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareDevelopmentActor } from "@/api/http/prepare-development-actor"
import { deleteSurvey } from "@open-base/core/talent/survey/application/delete-survey"
import { SurveyRepository } from "@open-base/core/talent/survey/infrastructure/repositories/survey.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ survey: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と調査台帳の変更権限を検査し、作成した人の調査だけを読んだ最新の版で、集めた回答と一緒に全ての版ごと消す。版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await prepareDevelopmentActor(c, "survey:write")
    const { survey: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const result = await deleteSurvey(new SurveyRepository(actor, actor.employeeId), {
      id,
      expected_revision,
    })
    if (result === "survey_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
