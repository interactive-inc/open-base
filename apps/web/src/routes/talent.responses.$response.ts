import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteResponse } from "@open-base/core/talent/survey/application/delete-response"
import { ResponseRepository } from "@open-base/core/talent/survey/infrastructure/repositories/response.repository"

const params = z.strictObject({ response: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と回答台帳の変更権限を検査し、回答した本人の回答だけを読んだ最新の版で全ての版ごと消す。版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "survey_response:write",
      "survey_response:read",
      "survey:read",
    )
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const { response: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const responseRepository = new ResponseRepository(context)
    const deleteResponse = new DeleteResponse(context, {
      responseRepository,
    })
    const result = await deleteResponse.execute({
      id,
      expected_revision,
    })
    if (result === "response_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
