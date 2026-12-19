import { saveResponse } from "@open-base/core/talent/survey/application/save-response"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareDevelopmentActor } from "@/api/http/prepare-development-actor"
import { responseCommandSchema } from "@open-base/core/talent/survey/domain/response-command"
import { ResponseRepository } from "@open-base/core/talent/survey/infrastructure/repositories/response.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と回答台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareDevelopmentActor(c, "survey_response:read")
    const repository = new ResponseRepository(actor, actor.employeeId)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と回答台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", responseCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareDevelopmentActor(c, "survey_response:write")
    const repository = new ResponseRepository(actor, actor.employeeId)
    const result = await saveResponse(repository, command, key.data, actor.employeeId)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
